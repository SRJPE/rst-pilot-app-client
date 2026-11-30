import * as WebBrowser from 'expo-web-browser'
import {
  Box,
  Button,
  Heading,
  HStack,
  KeyboardAvoidingView,
  Pressable,
  Text,
  VStack,
} from 'native-base'
import React, { useState } from 'react'
import { ImageBackground } from 'react-native'
import Constants from 'expo-constants'

import {
  // @ts-ignore
  EXPO_PUBLIC_CLIENT_ID,
} from '@env'
import {
  AuthRequest,
  AuthRequestPromptOptions,
  AuthSessionResult,
  DiscoveryDocument,
  exchangeCodeAsync,
  useAuthRequest,
  useAutoDiscovery,
} from 'expo-auth-session'
import { connect, useDispatch } from 'react-redux'
import api from '../api/axiosConfig'
import AppLogo from '../components/Shared/AppLogo'
import { saveUserCredentials } from '../redux/reducers/userCredentialsSlice'
import { AppDispatch, RootState } from '../redux/store'
import { getVisitSetupDefaults } from '../redux/reducers/visitSetupDefaults'
import { storeAccessTokens } from '../utils/authUtils'
import { InitialStateI as ConnectivityState } from '../redux/reducers/connectivitySlice'
import { InitialStateI as UserCredentialsState } from '../redux/reducers/userCredentialsSlice'
import { showSlideAlert } from '../redux/reducers/slideAlertSlice'
import { generateErrorMessage } from '../utils/helpers/helperFunctions'

WebBrowser.maybeCompleteAuthSession()

// Metro needs require() calls to be static/literal to bundle the asset, so
// this can't be a single dynamic `require(...${variant}...)` - branch on the
// known variants instead.
const SIGN_IN_BACKGROUND =
  Constants.expoConfig?.extra?.APP_VARIANT === 'yolo'
    ? require('../../assets/sign_in_background_ybfmp.jpg')
    : require('../../assets/sign_in_background.png')

const SignIn = ({
  userCredentialsStore,
  connectivityStore,
}: {
  userCredentialsStore: UserCredentialsState
  connectivityStore: ConnectivityState
}) => {
  const dispatch = useDispatch<AppDispatch>()

  // Endpoint
  const discovery = useAutoDiscovery(
    'https://rsttabletapp.b2clogin.com/rsttabletapp.onmicrosoft.com/B2C_1_signin/v2.0/'
  )
  const passwordResetDiscovery = useAutoDiscovery(
    'https://rsttabletapp.b2clogin.com/rsttabletapp.onmicrosoft.com/B2C_1_password_reset/v2.0/'
  )
  const redirectUri = 'com.onmicrosoft.rstb2c.rsttabletapp://oauth/redirect'
  const clientId = EXPO_PUBLIC_CLIENT_ID

  const [signInButtonDisabled, setSignInButtonDisabled] =
    useState<boolean>(false)

  // Request
  const [request, response, promptAsync] = useAuthRequest(
    {
      clientId,
      scopes: [
        'openid',
        'profile',
        'email',
        'offline_access',
        'https://rsttabletapp.onmicrosoft.com/jpe-server-api/api.read',
        'https://rsttabletapp.onmicrosoft.com/jpe-server-api/api.write',
      ],
      redirectUri,
    },
    discovery
  )
  const [pwResetRequest, pwResetResponse, pwResetPromptAsync] = useAuthRequest(
    {
      clientId,
      scopes: [
        'openid',
        'profile',
        'email',
        'offline_access',
        'https://rsttabletapp.onmicrosoft.com/jpe-server-api/api.read',
        'https://rsttabletapp.onmicrosoft.com/jpe-server-api/api.write',
      ],
      redirectUri,
    },
    passwordResetDiscovery
  )

  const handleUserAuthFlow = (
    promptAsyncFn: (
      options?: AuthRequestPromptOptions | undefined
    ) => Promise<AuthSessionResult>,
    requestObj: AuthRequest | null,
    discoveryObj: DiscoveryDocument | null
  ) =>
    promptAsyncFn().then((codeResponse: AuthSessionResult) => {
      setSignInButtonDisabled(true)
      if (requestObj && codeResponse?.type === 'success' && discoveryObj) {
        try {
          exchangeCodeAsync(
            {
              clientId,
              code: codeResponse.params.code,
              extraParams: requestObj.codeVerifier
                ? { code_verifier: requestObj.codeVerifier }
                : undefined,
              redirectUri,
            },
            discoveryObj
          )
            .then(async res => {
              try {
                const {
                  accessToken,
                  refreshToken,
                  idToken,
                  issuedAt,
                  expiresIn,
                } = res

                await storeAccessTokens({
                  accessToken,
                  refreshToken,
                  idToken,
                  expiresIn,
                  issuedAt,
                })

                const userRes = await api.get('user/current', {
                  headers: {
                    idToken: idToken as string,
                    ['Authorization']: `Bearer ${accessToken}`,
                  },
                })

                const personnelResponse = await api.get(
                  `personnel/azure/${userRes.data.azureUid}`,
                  {
                    headers: {
                      idToken: idToken as string,
                      ['Authorization']: `Bearer ${accessToken}`,
                    },
                  }
                )

                const userProgramsResponse = await api.get(
                  `program/personnel/${personnelResponse.data.id}`,
                  {
                    headers: {
                      authorization: `Bearer ${accessToken}` as string,
                      idToken: idToken as string,
                    },
                  }
                )

                dispatch(getVisitSetupDefaults(personnelResponse.data.id))

                dispatch(
                  saveUserCredentials({
                    ...userCredentialsStore,
                    ...userRes.data,
                    ...personnelResponse.data,
                    userPrograms: userProgramsResponse.data,
                  })
                )
              } catch (error: any) {
                const errorMessage = generateErrorMessage(error)
                showSlideAlert(dispatch, errorMessage, 'error', 5000)
              }
            })
            .finally(() => setSignInButtonDisabled(false))
        } catch (error) {
          console.error('Error exchanging code:', error)
          setSignInButtonDisabled(false)
        }
      }
    })

  return (
    <KeyboardAvoidingView flex='1' behavior='padding'>
      <ImageBackground
        style={[{ flex: 1 }]}
        source={SIGN_IN_BACKGROUND}
        resizeMode='cover'
      >
        <Box
          position='absolute'
          top={0}
          bottom={0}
          left={0}
          right={0}
          bg='black'
          opacity={0.6}
        />
        <VStack justifyContent='center' alignItems='center' mt='120' space={10}>
          <AppLogo imageSize={375} />
          <Heading color='#FFF' fontWeight={300} fontSize='7xl'>
            DataTackle{' '}
          </Heading>
          <Button
            borderRadius={10}
            bg='primary'
            h='60px'
            w='450px'
            shadow='5'
            _disabled={{
              opacity: '75',
            }}
            disabled={signInButtonDisabled}
            onPress={() => {
              if (
                connectivityStore.isConnected &&
                connectivityStore.isInternetReachable
              ) {
                handleUserAuthFlow(promptAsync, request, discovery)
              } else {
                showSlideAlert(
                  dispatch,
                  'No network connection. Try signing in when connection is restored',
                  'error',
                  5000
                )
              }
            }}
          >
            <Text fontSize='xl' fontWeight='bold' color='white'>
              Sign In
            </Text>
          </Button>
          <HStack justifyContent='space-between' w='400px'>
            <Pressable
              onPress={() =>
                handleUserAuthFlow(
                  pwResetPromptAsync,
                  pwResetRequest,
                  passwordResetDiscovery
                )
              }
            >
              <Text color='#fff' fontSize='lg'>
                Forgot Password
              </Text>
            </Pressable>
          </HStack>
        </VStack>
      </ImageBackground>
    </KeyboardAvoidingView>
  )
}

const mapStateToProps = (state: RootState) => {
  return {
    userCredentialsStore: state.userCredentials,
    connectivityStore: state.connectivity,
  }
}

export default connect(mapStateToProps)(SignIn)
