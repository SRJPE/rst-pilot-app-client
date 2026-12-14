import './gesture-handler'
import '@/global.css'
import { GluestackUIProvider } from '@/components/ui/gluestack-ui-provider'
import AppContainer from './src'
import MainDrawerNavigator from './src/navigators/MainDrawerNavigator'
import { useTokenAutoRefresh } from './src/utils/hooks/useTokenAutoRefresh'
import AppErrorBoundary from './src/components/Shared/AppErrorBoundary'
import { wrapObserveRoot } from './src/utils/observe'

function App() {
  useTokenAutoRefresh()

  return (
    <GluestackUIProvider mode='light'>
      <AppContainer>
        {/* Inside AppContainer so redux, persistence and navigation are
            available to the fallback screen. */}
        <AppErrorBoundary>
          <MainDrawerNavigator />
        </AppErrorBoundary>
      </AppContainer>
    </GluestackUIProvider>
  )
}

// Adds EAS Observe startup metrics when the native module is in the build;
// otherwise returns App unchanged (Expo Go, older builds receiving an OTA).
export default wrapObserveRoot(App)
