import * as yup from 'yup'

export const getValidator = (field: any) => {
  let validator = yup.string() as any // Default to string validation

  if (field.fieldName === 'secchi') {
    validator = yup
      .mixed()
      .nullable()
      .test(
        'secchi-value',
        'Must be a number or "Too Clear for Secchi"',
        (value: any) => {
          if (value === null || value === undefined || value === '') return true
          if (value === 'Too Clear for Secchi') return true
          const num = Number(value)
          return !isNaN(num) && num >= 0
        }
      )
    if (field.required) {
      validator = validator.required('Secchi is required')
    } else {
      validator = validator.nullable()
    }
    return validator
  }

  if (field.fieldType === 'email') {
    validator = yup.string().email('Invalid email format')
  } else if (field.fieldType === 'input') {
    if (field.inputType === 'text') {
      validator = yup.string()
    } else {
      // Any non-text 'input' field is numeric - deliberately not gated on
      // inputType === 'float'/'integer' alone, since dashboard-created custom
      // fields don't collect inputType yet (it defaults to null) and would
      // otherwise fall through to the default yup.string() validator above,
      // silently skipping min/max threshold enforcement entirely.
      validator = yup.number()
      validator = validator.min(0, `Measurement required`)
      // != null (not truthy) so a configured threshold of 0 - e.g. pH's
      // minThreshold of 0 - still gets enforced instead of being skipped.
      if (field.minThreshold != null) {
        validator = validator.min(
          field.minThreshold,
          `${field.displayName} must be >= ${field.minThreshold}`
        )
      }
      if (field.maxThreshold != null) {
        validator = validator.max(
          field.maxThreshold,
          `${field.displayName} must be at <= ${field.maxThreshold}`
        )
      }
    }
    if (field.required) {
      validator = validator.typeError('Must be a number')
    } else {
      validator = validator.transform((value: any, originalValue: string) => {
        return originalValue === '' ? null : value
      })
    }
  } else if (field.fieldType === 'boolean') {
    validator = yup.boolean()
  }

  if (field.required) {
    validator = validator.required(`${field.displayName} is required`)
  } else {
    validator = validator.nullable()
  }

  if (field.minLength) {
    validator = validator.min(
      field.minLength,
      `${field.displayName} must be at least ${field.minLength} characters`
    )
  }

  if (field.maxLength) {
    validator = validator.max(
      field.maxLength,
      `${field.displayName} must be at most ${field.maxLength} characters`
    )
  }

  return validator
}

/*----------------------------------------------------------------
  TRAP VISIT SCHEMAS
----------------------------------------------------------------*/

export const trapVisitSchema = yup.object().shape({
  stream: yup.string().required('Stream required'),
  trapSite: yup.string().when('stream', {
    is: (val: string) => val !== null,
    then: yup.string().required('Trap site required'),
  }),
  crew: yup.array().min(1, 'At least 1 crew member is required').required(),
  trapName: yup.array().min(1, 'At least 1 trap name is required').required(),
})

export const generateTrapVisitSchema = (fields: Array<any>) => {
  const sectionFields = fields.filter(
    (field: any) => field.formSection === 'Visit Setup'
  )
  // always required
  let schema: { [key: string]: any } = {
    stream: yup.string().required('Stream required'),
    trapSite: yup.string().when('stream', {
      is: (val: string) => val !== null,
      then: yup.string().required('Trap site required'),
    }),
    crew: yup.array().min(1, 'At least 1 crew member is required').required(),
    trapName: yup.array().min(1, 'At least 1 trap name is required').required(),
  }

  sectionFields.forEach(field => {
    const validator = getValidator(field)

    schema[field.fieldName] = validator
  })

  return yup.object().shape(schema)
}

export const generateDynamicTrapOpsSchema = (
  fields: Array<any>,
  conditionCode?: string | null,
  isLegacyProgram?: boolean
) => {
  const sectionFields = fields.filter(
    (field: any) => field.formSection === 'Trap Operations'
  )

  // Mirrors the render-side gate in TrapOperations.tsx exactly
  // (isCoreLegacyProgram(...) || shouldRenderField(...)): a field hidden
  // because a program's config doesn't include it must not still be
  // required, or the form becomes permanently unsubmittable - the field
  // needed to clear the error isn't even on screen. Confirmed with Butte
  // Creek (not a core-legacy program) missing waterTemperature from its
  // Trap Operations config.
  const isFieldConfigured = (fieldName: string) =>
    isLegacyProgram ||
    sectionFields.some(field => field.fieldName === fieldName)

  // always required
  let schema: { [key: string]: any } = {
    trapStatus: yup.string().required('Trap status required'),
    reasonNotFunc: yup.string().when('trapStatus', {
      is: (val: string) =>
        ['trap functioning but not normally', 'trap not functioning'].includes(
          val
        ),
      then: yup.string().required('Reason for trap malfunction required'),
    }),
    flowMeasure: yup
      .number()
      .nullable()
      .transform(normalizeNumber)
      .when('trapStatus', {
        is: trapRestart,
        then: yup.number().transform(normalizeNumber).nullable().optional(),
        otherwise: yup.number().nullable().transform(normalizeNumber),
        // .required('Flow measure is required'),
      }),
    waterTemperature: isFieldConfigured('waterTemperature')
      ? yup
          .number()
          .nullable()
          .transform(normalizeNumber)
          .when('trapStatus', {
            is: trapRestart,
            then: yup.number().nullable().transform(normalizeNumber).optional(),
            otherwise: yup
              .number()
              .nullable()
              .transform(normalizeNumber)
              .required('Temperature is required'),
          })
      : yup.number().nullable().transform(normalizeNumber),
    waterTurbidity: yup
      .number()
      .nullable()
      .transform((value, originalValue) => {
        if (
          originalValue === '' ||
          originalValue === null ||
          originalValue === undefined
        )
          return null
        return value
      })
      // .required('Flow measure is required')
      .typeError('Value must be a number'),
  }

  sectionFields.forEach(field => {
    let validator = yup.string() as any // Default to string validation

    if (field.fieldName === 'ysiTurbidity') {
      validator = yup.number().typeError('Must be a number')
      validator = validator.required(`Measurement required`)
      schema.turbidity1 = validator
      schema.turbidity2 = validator
      schema.turbidity3 = validator
      return
    }

    if (field.fieldName === 'riverDepth') {
      validator = yup.number().typeError('Must be a number')

      schema.riverLeft = validator
      schema.riverCenter = validator
      schema.riverRight = validator
      return
    }
    if (field.fieldName === 'rpmBefore') {
      validator = yup
        .number()
        .typeError('Must be a number')
        .nullable()
        .min(0, 'Measurement must be >= 0')
        .max(30, 'Measurement must be ≤ 30')
      schema.rpm1 = validator.required('Enter at least one RPM')
      schema.rpm2 = validator
      schema.rpm3 = validator
      return
    }

    validator = getValidator(field)

    if (['length', 'width', 'depth'].includes(field.fieldName)) {
      const dimensionsOptional = conditionCode === '4'
      if (dimensionsOptional) {
        validator = validator.nullable().optional()
      }
    }

    schema[field.fieldName] = validator
  })

  return yup.object().shape(schema)
}

const trapRestart = (val?: string) => {
  return val === 'trap not in service - restart trapping'
}

const normalizeNumber = (value: any, originalValue: any) => {
  if (originalValue === '' || originalValue === null) {
    return null
  }
  if (Number.isNaN(value)) {
    return null
  }
  return value
}

export const trapOperationsSchema = yup.object().shape({
  trapStatus: yup.string().required('Trap status required'),
  reasonNotFunc: yup.string().when('trapStatus', {
    is: (val: string) =>
      ['trap functioning but not normally', 'trap not functioning'].includes(
        val
      ),
    then: yup.string().required('Reason for trap malfunction required'),
  }),

  flowMeasure: yup
    .number()
    .nullable()
    .transform(normalizeNumber)
    .typeError('Value must be a number')
    .when('trapStatus', {
      is: trapRestart,
      then: yup.number().nullable().optional(),
      otherwise: yup.number().nullable().required('Flow measure is required'),
    }),

  waterTemperature: yup
    .number()
    .nullable()
    .transform(normalizeNumber)
    .typeError('Value must be a number')
    .when('trapStatus', {
      is: trapRestart,
      then: yup.number().nullable().optional(),
      otherwise: yup.number().nullable().required('Temperature is required'),
    }),

  flowMeasureUnit: yup.string(),
  waterTemperatureUnit: yup.string(),

  waterTurbidity: yup.lazy(value =>
    value === '' || value === null
      ? yup.number().nullable().notRequired()
      : yup
          .number()
          .nullable()
          .typeError('Value must be a number')
          .positive('Value should be positive')
  ),

  waterTurbidityUnit: yup.string(),

  rpm1: yup
    .number()
    .min(0, 'Measurement must be >= 0')
    .nullable()
    .max(30, 'Measurement must be ≤ 30')
    .transform(normalizeNumber)
    .typeError('Value must be a number')
    .when('trapStatus', {
      is: trapRestart,
      then: yup.number().nullable().optional(),
      otherwise: yup.number().nullable().required('Enter at least one RPM'),
    }),

  rpm2: yup
    .number()
    .min(0, 'Measurement must be >= 0')
    .max(30, 'Measurement must be ≤ 30')
    .nullable()
    .transform(normalizeNumber)
    .typeError('Value must be a number'),

  rpm3: yup
    .number()
    .min(0, 'Measurement must be >= 0')
    .max(30, 'Measurement must be ≤ 30')
    .nullable()
    .transform(normalizeNumber)
    .typeError('Value must be a number'),
})

export const trapPostProcessingSchema = yup.object().shape({
  debrisVolume: yup.number().nullable().typeError('Value must be a number'),
  // .required('Debris volume required'),
  totalRevolutions: yup.number().nullable().typeError('Value must be a number'),
  // .required('Total revolutions required'),
  // waterTurbidity: yup
  //   .number()
  //   .typeError('Value must be a number')
  //   .required('Water Turbidity Required'),
  // waterTurbidity: yup
  //   .mixed()
  //   .test('is-empty-or-number', 'Value must be a number', value => {
  //     return value === '' || value === null || !isNaN(value)
  //   }),
  comments: yup.string(),
  rpm1: yup
    .number()
    .min(0, 'Measurement must be >= 0')
    .nullable()
    .max(30, 'Measurement must be ≤ 30')
    .typeError('Value must be a number')
    .required('Enter at least one measurement'),
  rpm2: yup
    .number()
    .min(0, 'Measurement must be >= 0')
    .max(30, 'Measurement must be ≤ 30')
    .nullable()
    .typeError('Value must be a number')
    .transform((value, originalValue) => {
      return originalValue === '' ? null : value
    }),
  rpm3: yup
    .number()
    .min(0, 'Measurement must be >= 0')
    .max(30, 'Measurement must be ≤ 30')
    .nullable()
    .transform((value, originalValue) => {
      return originalValue === '' ? null : value
    })
    .typeError('Value must be a number'),

  trapLongitude: yup.number().nullable().typeError('Value must be a number'),
  trapLatitude: yup.number().nullable().typeError('Value must be a number'),
})

export const generateDynamicTrapPostProcessingSchema = (fields: Array<any>) => {
  const sectionFields = fields.filter(
    (field: any) => field.formSection === 'Trap Post-Processing'
  )
  // always required
  let schema: { [key: string]: any } = {
    rpm1: yup
      .number()
      .positive('Measurement must be > 0')
      .nullable()
      .max(30, 'Measurement must be ≤ 30')
      .transform((value, originalValue) => {
        return originalValue === '' ? null : value
      })
      .typeError('Value must be a number'),
    rpm2: yup
      .number()
      .positive('Measurement must be > 0')
      .max(30, 'Measurement must be ≤ 30')
      .nullable()
      .transform((value, originalValue) => {
        return originalValue === '' ? null : value
      })
      .typeError('Value must be a number'),
    rpm3: yup
      .number()
      .positive('Measurement must be > 0')
      .max(30, 'Measurement must be ≤ 30')
      .nullable()
      .transform((value, originalValue) => {
        return originalValue === '' ? null : value
      })
      .typeError('Value must be a number'),
  }

  sectionFields.forEach(field => {
    if (field.fieldName === 'rpmAfter') {
      return
    }
    const validator = getValidator(field)
    schema[field.fieldName] = validator
  })

  return yup.object().shape(schema)
}

export const fishProcessingSchema = yup.object().shape({
  fishProcessedResult: yup.string().required('Fish Processed status required'),
  reasonForNotProcessing: yup.string().when('fishProcessedResult', {
    is: (val: string) => val?.includes('no catch data'),
    then: schema => schema.required('Reason for not processing required'),
    otherwise: schema => schema.optional(),
  }),
  // willBeHoldingFishForMarkRecapture:
})

export const addIndividualFishSchema = yup.object().shape({
  species: yup.string().required('Fish species required'),
  forkLength: yup
    .number()
    .required('Fish fork length required')
    .typeError('Value must be a number'),
  run: yup
    .string()
    // .required('Run required')
    .nullable()
    .typeError('Value must be a number'),
  weight: yup.number().nullable().typeError('Value must be a number'),
  lifeStage: yup.string().required('Fish life stage required'),
  adiposeClipped: yup
    .boolean()
    .required('Fish adipose clipped status required'),
  existingMark: yup.string(),
  dead: yup.boolean().required('Fish mortality required'),
  willBeUsedInRecapture: yup
    .boolean()
    .required('Marked for recapture required'),
})

export const addIndividualFishSchemaOptionalLifeStage = yup.object().shape({
  species: yup.string().required('Fish species required'),
  forkLength: yup
    .number()
    .required('Fish fork length required')
    .typeError('Value must be a number'),
  run: yup
    .string()
    // .required('Run required')
    .nullable()
    .typeError('Value must be a number'),
  weight: yup.number().nullable().typeError('Value must be a number'),
  lifeStage: yup.string(),
  adiposeClipped: yup
    .boolean()
    .required('Fish adipose clipped status required'),
  existingMark: yup.string(),
  dead: yup.boolean().required('Fish mortality required'),
  willBeUsedInRecapture: yup
    .boolean()
    .required('Marked for recapture required'),
})

export const addIndividualFishSchemaOtherSpecies = yup.object().shape({
  species: yup.string().required('Fish species required'),
  forkLength: yup
    .number()
    .required('Fish fork length required')
    .typeError('Value must be a number'),
  run: yup
    .string()
    // .required('Run required')
    .nullable()
    .typeError('Value must be a number'),
  weight: yup.number().nullable().typeError('Value must be a number'),
  lifeStage: yup.string(),
  adiposeClipped: yup.boolean(),
  existingMark: yup.string(),
  dead: yup.boolean().required('Fish mortality required'),
  willBeUsedInRecapture: yup.boolean(),
})

export const addMarksOrTagsSchema = yup.object().shape({
  markType: yup.string().required('Mark Type is required'),
  markCode: yup.string().required('Mark Code is required'),
  // position: yup.string()
  crewMember: yup.string().required('Crew Member is required'),
  // comments: yup.string(),
})

export const generateDynamicGeneticsSchema = (fields: Array<any>) => {
  const sectionFields = fields.filter(
    (field: any) => field.formSection === 'Genetics'
  )
  // always required
  let schema: { [key: string]: any } = {
    sampleId: yup.string().required('Sample ID Number required'),
    mucusSwab: yup.boolean().required('Mucus Swab collection status required'),
    finClip: yup.boolean().required('Fin Clip collection status required'),
    crewMember: yup.string().required('Crew Member required'),
  }

  sectionFields.forEach(field => {
    const validator = getValidator(field)

    schema[field.fieldName] = validator
  })

  return yup.object().shape(schema)
}

export const addGeneticsSampleSchema = yup.object().shape({
  sampleId: yup.string().required('Sample ID Number required'),
  mucusSwab: yup.boolean().required('Mucus Swab collection status required'),
  finClip: yup.boolean().required('Fin Clip collection status required'),
  crewMember: yup.string().required('Crew Member required'),
  // comments: yup.string(),
})

export const addPlusCountsSchema = yup.object().shape({
  species: yup.string().required('Species required'),
  // lifeStage: yup.string().required('Life stage required'),
  // run: yup.string().required('Run required'),
  count: yup
    .number()
    .required('Count is required')
    .typeError('Value must be a number'),
  plusCountMethod: yup.string().required('Plus count method required'),
  dead: yup.boolean().required('Fish mortality required'),
})

/*----------------------------------------------------------------
  MARK RECAPTURE SCHEMAS
----------------------------------------------------------------*/

export const releaseTrialSchema = yup.object().shape({
  wildCount: yup
    .number()
    .required('Wild count is required')
    .typeError('Value must be a number'),
  deadWildCount: yup
    .number()
    .required('Dead wild count is required')
    .typeError('Value must be a number'),
  willSupplement: yup.boolean().required('Field required'),
  hatcheryCount: yup.number().when('willSupplement', {
    is: true,
    then: yup
      .number()
      .required('Hatchery count is required')
      .typeError('Value must be a number'),
    otherwise: yup
      .number()
      .transform(value => (isNaN(value) ? 0 : value))
      .typeError('Value must be a number')
      .notRequired(),
  }),
  runIDHatchery: yup.string().when('willSupplement', {
    is: true,
    then: yup.string().required('Hatchery Run ID is required'),
  }),
  runWeightHatchery: yup.number().when('willSupplement', {
    is: true,
    then: yup
      .number()

      .nullable()
      .typeError('Value must be a number'),
    otherwise: yup
      .number()
      .transform(value => (isNaN(value) ? 0 : value))
      .typeError('Value must be a number')
      .notRequired(),
  }),
  runForkLengthHatchery: yup.number().when('willSupplement', {
    is: true,
    then: yup
      .number()

      .nullable()
      .typeError('Value must be a number'),
    otherwise: yup
      .number()
      .transform(value => (isNaN(value) ? 0 : value))
      .typeError('Value must be a number')
      .notRequired(),
  }),
  deadHatcheryCount: yup.number().when('willSupplement', {
    is: true,
    then: yup
      .number()
      .required('Hatchery dead count is required')
      .typeError('Value must be a number'),
    otherwise: yup
      .number()
      .transform(value => (isNaN(value) ? 0 : value))
      .typeError('Value must be a number')
      .notRequired(),
  }),
})

export const releaseTrialDataEntrySchema = yup.object().shape({
  // markType: yup.string().required('Mark type required'),
  // markColor: yup.string().when('markType', {
  //   is: 'Bismark Brown',
  //   then: yup.string().nullable(),
  //   otherwise: yup.string().required('Mark color required'),
  // }),
  // markPosition: yup.string().when('markType', {
  //   is: 'Bismark Brown',
  //   then: yup.string().nullable(),
  //   otherwise: yup.string().required('Mark position required'),
  // }),
  appliedMarks: yup.array(),
  releaseLocation: yup.string().required('Release location required'),
  // releaseTime: yup.
})

export const addAnotherMarkSchema = yup.object().shape({
  markType: yup.string().required('Mark type required'),
  markColor: yup.string().required('Mark color required'),
  markPosition: yup.string().required('Mark position required'),
})

// A mark already on the fish when caught (existing_marks). Color and position
// don't apply to every mark type - a coded wire tag has no color, bismark
// brown has no position - so only the type is required. The code (e.g. a
// CWT's tag code) is stored in existing_marks.mark_code (varchar 25).
export const existingMarkSchema = yup.object().shape({
  markType: yup.string().required('Mark type required'),
  markColor: yup.string().nullable(),
  markPosition: yup.string().nullable(),
  markCode: yup
    .string()
    .nullable()
    .max(25, 'Mark code must be 25 characters or fewer'),
})

export const addAnotherMarkMultiLocationSchema = yup.object().shape({
  markType: yup.string().required('Mark type required'),
  markColor: yup.string().required('Mark color required'),
  markPosition: yup.string().required('Mark position required'),
  fishCount: yup
    .number()
    .typeError('Fish count required')
    .required('Fish count required')
    .positive('Must be positive')
    .integer('Must be a whole number'),
  releaseSiteName: yup.string().required('Release location required'),
})

export const releaseTrialDataEntryMultiLocationSchema = yup.object().shape({
  appliedMarks: yup.array(),
})
export const batchCharacteristicsSchema = yup.object().shape({
  species: yup.string().required('Species required'),
  // fishConditions: yup.any().required('Fish Condition required'),
})
export const multiSpeciesBatchCharacteristicsSchema = yup.object().shape({
  multiSpecies: yup
    .array(yup.string())
    .required('Species required')
    .min(1, 'At least one species required'),
  // fishConditions: yup.any().required('Fish Condition required'),
})

/*----------------------------------------------------------------
  CREATE NEW PROGRAM SCHEMAS
  ----------------------------------------------------------------*/
//needs to be completed:
export const trappingSitesSchema = yup.object().shape({
  trapName: yup.string().required('Trap name required'),
  trapLatitude: yup
    .number()
    // .nullable()
    .required('Trap latitude required')
    .typeError('Value must be a number'),
  trapLongitude: yup
    .number()
    // .nullable()
    .required('Trap Longitude required')
    .typeError('Value must be a number'),
  coneSize: yup
    .number()
    // .nullable()
    .required('Cone Size required')
    .typeError('Value must be a number'),
  USGSStationNumber: yup
    .number()
    // .nullable()
    .required('USGS Station Number required')
    .typeError('Value must be a number')
    .test(
      'length',
      'USGS Station Number must be between 8 and 15 digits',
      value => {
        const safeValue = value?.toString() || 0
        return (
          safeValue.toString().length >= 8 && safeValue.toString().length <= 15
        )
      }
    ),
  releaseSiteName: yup.string().required('Release site name required'),
  releaseSiteLatitude: yup
    .number()
    // .nullable()
    .required('Trap latitude required')
    .typeError('Value must be a number'),
  releaseSiteLongitude: yup
    .number()
    // .nullable()
    .required('Trap latitude required')
    .typeError('Value must be a number'),
})

export const crewMembersLeadSchema = yup.object().shape({
  agency: yup.string().required('Agency required'),
  orcidId: yup.string().nullable(),
})
export const crewMembersSchema = yup.object().shape({
  firstName: yup.string().required('First name required'),
  lastName: yup.string().required('Last name required'),
  phoneNumber: yup
    .string()
    // .required('Phone number required')
    .matches(/^\d{3}-\d{3}-\d{4}$/, 'Phone number is not valid'),
  email: yup
    .string()
    .required('Email required')
    .email('Email format is not valid'),
  agency: yup.string().required('Agency required'),
  orcidId: yup.string().nullable(),
})
export const hatcheryInformationSchema = yup.object().shape({
  hatchery: yup.string().required('Hatchery required'),
  frequencyOfReceivingFish: yup.string().required('Frequency required'),
  expectedNumberOfFishReceivedAtEachPickup: yup
    .number()
    .required('Number of fish required')
    .typeError('Value must be a number'),
})
export const trappingProtocolsSchema = yup.object().shape({
  species: yup.string().required('Species required'),
  run: yup.string().required('Run required'),
  lifeStage: yup.string().required('Life Stage required'),
  numberMeasured: yup
    .number()
    .required('Number Measured required')
    .typeError('Value must be a number'),
})
export const permittingInformationSchema = yup.object().shape({
  waterTemperatureThreshold: yup
    .number()
    .nullable()
    .required('Temperature threshold required')
    .typeError('Value must be a number'),
  flowThreshold: yup
    .number()
    .nullable()
    .required('Flow threshold required')
    .typeError('Value must be a number'),
  trapCheckFrequency: yup
    .string()
    .nullable()
    .required('Trap check frequency required'),
})
export const takeAndMortalitySchema = yup.object().shape({
  species: yup.string().required('Species required'),
  listingUnitOrStock: yup.string().required('Required value'),
  lifeStage: yup.string().required('Species required'),
  expectedTake: yup
    .number()
    .nullable()
    .required('Expected Take required')
    .typeError('Value must be a number'),
  indirectMortality: yup
    .number()
    .nullable()
    .required('Indirect Mortality required')
    .typeError('Value must be a number'),
})
export const setUpNewProgramSchema = yup.object().shape({
  monitoringProgramName: yup.string().required('Program name required'),
  streamName: yup.string().required('Stream name required'),
  fundingAgency: yup.string().required('Funding agency required'),
  copyExistingProgram: yup
    .string()
    .is(['true', 'false'])
    .required('Existing program required'),
  program: yup
    .string()
    .nullable()
    .when('copyExistingProgram', {
      is: 'true',
      then: yup.string().required('Program required'),
      otherwise: yup.string().nullable(),
    }),
})

export const groupTrapSitesSchema = yup.object().shape({
  numberOfTrapSites: yup
    .number()
    .min(2)
    .required('Number of trap sites required'),

  orcidId: yup.string().nullable(),
})
