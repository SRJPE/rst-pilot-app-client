import React from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import { flushPersistedState } from '../../utils/persistence'
import { logEvent, reportError } from '../../utils/observe'

/**
 * Catches render errors anywhere in the app. Without it, a render error in a
 * release build closes the app, which crews see as a restart. All form data is
 * already persisted (and autosaved as drafts while typing), so the fallback
 * tells the user it's safe and lets them retry or go Home.
 *
 * Errors are reported to EAS Observe when it's in the build. Keep this outside
 * the navigator but inside NavigationContainer, so the fallback can navigate.
 */
type State = { error: Error | null }

export default class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    reportError(error)
    logEvent(
      'app.render_error',
      {
        message: String(error?.message ?? error).slice(0, 300),
        componentStack: String(info?.componentStack ?? '').slice(0, 1000),
      },
      'error'
    )
    // Get everything in redux onto disk in case the app is closed from here.
    flushPersistedState()
  }

  reset = () => this.setState({ error: null })

  render() {
    if (this.state.error) {
      return <ErrorFallback onReset={this.reset} />
    }
    return this.props.children
  }
}

const ErrorFallback = ({ onReset }: { onReset: () => void }) => {
  const navigation = useNavigation<any>()

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Something went wrong</Text>
      <Text style={styles.body}>
        Your data has been saved. Tap Try Again to go back to where you were, or
        Go to Home. A trap visit in progress can be resumed from Home.
      </Text>
      <View style={styles.buttons}>
        <Pressable style={styles.button} onPress={onReset}>
          <Text style={styles.buttonText}>Try Again</Text>
        </Pressable>
        <Pressable
          style={[styles.button, styles.secondaryButton]}
          onPress={() => {
            try {
              navigation?.navigate('Home')
            } catch (error) {
              reportError(error)
            }
            onReset()
          }}
        >
          <Text style={[styles.buttonText, styles.secondaryButtonText]}>
            Go to Home
          </Text>
        </Pressable>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 40,
    backgroundColor: '#FFFFFF',
  },
  title: { fontSize: 32, fontWeight: '600', marginBottom: 16 },
  body: {
    fontSize: 20,
    textAlign: 'center',
    maxWidth: 600,
    marginBottom: 32,
  },
  buttons: { flexDirection: 'row', gap: 16 },
  button: {
    backgroundColor: '#007C7C',
    paddingVertical: 14,
    paddingHorizontal: 28,
    borderRadius: 8,
  },
  buttonText: { color: '#FFFFFF', fontSize: 20, fontWeight: '600' },
  secondaryButton: {
    backgroundColor: '#FFFFFF',
    borderWidth: 2,
    borderColor: '#007C7C',
  },
  secondaryButtonText: { color: '#007C7C' },
})
