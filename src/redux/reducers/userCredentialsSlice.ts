import { createSlice, createAsyncThunk } from '@reduxjs/toolkit'
import * as SecureStore from 'expo-secure-store'
import { add, cloneDeep } from 'lodash'
import api from '../../api/axiosConfig'
import { resetNavigationSlice } from './formSlices/navigationSlice'

export interface InitialStateI {
  displayName: string | null
  emailAddress: string | null
  azureUid: string | null
  firstName: string | null
  lastName: string | null
  agencyId: string | number | null
  agencyDefinition: string | null
  orcidId?: string | null
  role: 'lead' | 'non-lead' | null
  phone: string | null
  id: number | null
  userPrograms: any[]
}
const initialState: InitialStateI = {
  displayName: null,
  emailAddress: null,
  azureUid: null,
  firstName: null,
  lastName: null,
  agencyId: null,
  agencyDefinition: null,
  role: null,
  phone: null,
  id: null,
  userPrograms: [],
}

// Async actions API calls
export const getUserPrograms = createAsyncThunk(
  'userCredentials/getUserPrograms',
  async (personnelId: number) => {
    try {
      const response: any = await api.get(`program/personnel/${personnelId}`)
      return response.data
    } catch (error: any) {
      console.log('err', error)
      throw error
    }
  }
)

// Async actions API calls
export const updatePersonnelById = createAsyncThunk(
  'userCredentials/updatePersonnelById',
  async (updatedData: any) => {
    try {
      const { id } = updatedData
      delete updatedData.id
      delete updatedData.agencyDefinition
      const response: any = await api.put(`/personnel/id/${id}`, updatedData)
      return response.data
    } catch (error: any) {
      console.log('err', error)
      throw error
    }
  }
)

export const userCredentialsSlice = createSlice({
  name: 'userCredentials',
  initialState: initialState,
  reducers: {
    clearUserCredentials: state => {
      // Delete local tokens whether or not the server logout succeeds. When
      // the session is already dead (e.g. revoked refresh token) the logout
      // call 401s; deleting only on success left the bad tokens in place, so
      // every later request re-opened the Session Expired modal forever.
      const deleteTokens = () =>
        Promise.all([
          SecureStore.deleteItemAsync('userAccessToken'),
          SecureStore.deleteItemAsync('userRefreshToken'),
          SecureStore.deleteItemAsync('userIdToken'),
          SecureStore.deleteItemAsync('userAccessTokenExpiresAt'),
        ]).then(() => console.log('Tokens Deleted'))

      if (state.azureUid) {
        api
          .post(`user/${state.azureUid}/logout`)
          .catch(err => console.log('Server logout failed:', err?.message))
          .finally(deleteTokens)
      } else {
        deleteTokens()
      }
      console.log('state should be empty', initialState)
      resetNavigationSlice()
      return (state = cloneDeep(initialState))
    },
    saveUserCredentials: (state, action) => {
      console.log('PAYLOAD: ', action.payload)
      // state.storedCredentials = action.payload
      return (state = { ...action.payload })
    },
    updateUserPrograms: (state, action) => {
      state.userPrograms = action.payload
      return state
    },
    editProfile: (state, action) => {
      const { agency_definition, ...payload } = action.payload

      api.patch(`user/${state.azureUid}`, { ...action.payload }).catch(err => {
        throw err
      })
      api.put(`/personnel/${state.azureUid}`, {
        ...payload,
      })
      return (state = {
        ...state,
        azureUid: state.azureUid,
        displayName: `${action.payload.first_name} ${action.payload.last_name}`,
        emailAddress: state.emailAddress,
        firstName: action.payload.first_name,
        lastName: action.payload.last_name,
        phone: action.payload.phone,
        agencyId: action.payload.agency_id,
        agencyDefinition: agency_definition,
        role: action.payload.role,
      })
    },
    changePassword: (state, action) => {
      api
        .post(`user/${state.azureUid}/change-password`, action.payload)
        .then(response =>
          console.log(
            `Request Status: (${response.status}) ${response.statusText}`
          )
        )
    },
  },
  extraReducers: {
    // Add async and additional action types here, and handle loading state as needed
    [getUserPrograms.fulfilled.type]: (state, action) => {
      state.userPrograms = action.payload
    },
    [updatePersonnelById.fulfilled.type]: (state, action) => {
      console.log('Updated Personnel Response:', action.payload)
    },
  },
})

export const {
  saveUserCredentials,
  clearUserCredentials,
  changePassword,
  editProfile,
  updateUserPrograms,
} = userCredentialsSlice.actions

export default userCredentialsSlice.reducer
