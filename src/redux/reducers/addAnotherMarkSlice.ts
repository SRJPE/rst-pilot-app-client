import { createSlice } from '@reduxjs/toolkit'

interface InitialStateI {
  completed: boolean
  values: ReleaseMarkI
}

export interface ReleaseMarkI {
  markType: string
  markColor: string
  markPosition?: string
  bodyPart?: string
  // Code read off an existing mark, e.g. a hatchery CWT's tag code.
  markCode?: string
  releaseSiteId?: number | null
  releaseSiteName?: string | null
  fishCount?: number | null
}

const initialState: InitialStateI = {
  completed: false,
  values: {
    markType: '',
    markColor: '',
    markPosition: '',
    markCode: '',
    releaseSiteId: null,
    releaseSiteName: null,
    fishCount: null,
  },
}

export const addAnotherMarkSlice = createSlice({
  name: 'addAnotherMark',
  initialState: initialState,
  reducers: {
    resetAddAnotherMarkSlice: () => initialState,
    saveAddAnotherMark: (state, action) => {
      state.values = action.payload
    },

    markAddAnotherMarkCompleted: (state, action) => {
      state.completed = action.payload
    },
  },
})

export const {
  resetAddAnotherMarkSlice,
  saveAddAnotherMark,
  markAddAnotherMarkCompleted,
} = addAnotherMarkSlice.actions

export default addAnotherMarkSlice.reducer
