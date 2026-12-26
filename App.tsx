import React, { useState, useEffect } from 'react';
import { StyleSheet, View, Text, TouchableOpacity, SafeAreaView, StatusBar, Platform } from 'react-native';
import * as Updates from 'expo-updates';
import * as Notifications from 'expo-notifications';
import { AppProvider, useApp } from './src/context/AppContext';
import { Header } from './src/components/Header';
import { RoleSelectorModal } from './src/components/RoleSelectorModal';
import { PinAccessModal } from './src/components/PinAccessModal';
import { ClientHomeView } from './src/screens/ClientHomeView';
import { BookingFlowView } from './src/screens/BookingFlowView';
import { GestorBarberView } from './src/screens/GestorBarberView';
import { GestorBeautyView } from './src/screens/GestorBeautyView';
import { StaffView } from './src/screens/StaffView';
import { AdminConfigView } from './src/screens/AdminConfigView';
import { Appointment, SalonBranch } from './src/types';
import { SplashScreen } from './src/components/SplashScreen';
import { OpeningNoticeOverlay } from './src/components/OpeningNoticeOverlay';
import { BookingSuccessModal } from './src/components/BookingSuccessModal';
import { subscribeToSingleAppointment } from './src/services/firebaseService';
import { PENDING_STRIPE_APPOINTMENT_KEY } from './src/services/stripeService';

if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

function MainScreen() {
  const { role, setRole, activeBranch, setActiveBranch, activeNotification, dismissNotification, cloudConnected } = useApp();
  const [roleModalVisible, setRoleModalVisible] = useState(false);
  const [pinModalVisible, setPinModalVisible] = useState(false);
  const [inBookingFlow, setInBookingFlow] = useState(false);
  const [stripeReturnAppointmentId, setStripeReturnAppointmentId] = useState<string | null>(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
    try {
      const params = new URLSearchParams(window.location.search);
      const status = params.get('stripe_status');
      const appId = params.get('appointmentId') || window.sessionStorage?.getItem(PENDING_STRIPE_APPOINTMENT_KEY);
      return status && appId ? appId : null;
    } catch {
      return null;
    }
  });
  const [stripeReturnAppointment, setStripeReturnAppointment] = useState<Appointment | null>(null);

  // Limpa query params de retorno do Stripe Checkout na Web (?stripe_status=success|cancelled&appointmentId=...)
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || !stripeReturnAppointmentId) return;
    try {
      window.sessionStorage?.removeItem(PENDING_STRIPE_APPOINTMENT_KEY);
      const cleanUrl = `${window.location.origin}${window.location.pathname}`;
      window.history.replaceState({}, document.title, cleanUrl);
    } catch {
      // ignore URL cleanup errors
    }
  }, [stripeReturnAppointmentId]);

  useEffect(() => {
    if (!stripeReturnAppointmentId || !cloudConnected) return;
    const unsub = subscribeToSingleAppointment(stripeReturnAppointmentId, app => {
      if (app) {
        setStripeReturnAppointment(app);
      }
    });
    return () => {
      if (unsub) unsub();
    };
  }, [stripeReturnAppointmentId, cloudConnected]);

  const handleSelectBranch = (branch: SalonBranch) => {
    setActiveBranch(branch);
    setInBookingFlow(true);
  };

  const handleBackToHome = () => {
    setInBookingFlow(false);
  };

  const handleGoHome = () => {
    setRole('client');
    setInBookingFlow(false);
  };

  const renderContent = () => {
    switch (role) {
      case 'client':
        if (inBookingFlow) {
          return <BookingFlowView onBackToHome={handleBackToHome} />;
        }
        return (
          <ClientHomeView
            onSelectBranch={handleSelectBranch}
            onOpenPinModal={() => setPinModalVisible(true)}
          />
        );

      case 'gestor_barber':
        return <GestorBarberView />;

      case 'gestor_beauty':
        return <GestorBeautyView />;

      case 'staff':
        return <StaffView />;

      case 'admin':
        return <AdminConfigView />;

      default:
        return (
          <ClientHomeView
            onSelectBranch={handleSelectBranch}
            onOpenPinModal={() => setPinModalVisible(true)}
          />
        );
    }
  };

  const isBeauty = activeBranch === 'beauty';

  return (
    <SafeAreaView
      style={[
        styles.safeArea,
        { backgroundColor: isBeauty ? '#FAF7F2' : '#0D0D11' },
      ]}
    >
      <StatusBar
        barStyle={isBeauty ? 'dark-content' : 'light-content'}
        backgroundColor={isBeauty ? '#FAF7F2' : '#0D0D11'}
      />
      {activeNotification && (
        <View
          style={[
            styles.notificationBanner,
            activeNotification.branch === 'barber'
              ? styles.bannerBarber
              : styles.bannerBeauty,
          ]}
        >
          <View style={{ flex: 1, paddingRight: 8 }}>
            <Text
              style={[
                styles.bannerTitle,
                activeNotification.branch === 'beauty' && { color: '#9D7A2A' },
              ]}
            >
              {activeNotification.title}
            </Text>
            <Text
              style={[
                styles.bannerMessage,
                activeNotification.branch === 'beauty' && { color: '#1F2937' },
              ]}
            >
              {activeNotification.message}
            </Text>
          </View>
          <TouchableOpacity onPress={dismissNotification} style={styles.bannerCloseBtn}>
            <Text style={styles.bannerCloseText}>✕</Text>
          </TouchableOpacity>
        </View>
      )}

      {(role !== 'client' || inBookingFlow) && (
        <Header
          onOpenPinModal={() => setPinModalVisible(true)}
          onOpenRoleModal={() => setRoleModalVisible(true)}
          onGoHome={handleGoHome}
        />
      )}

      <View style={styles.mainBody}>{renderContent()}</View>

      <PinAccessModal
        visible={pinModalVisible}
        onClose={() => setPinModalVisible(false)}
      />

      <RoleSelectorModal
        visible={roleModalVisible}
        onClose={() => setRoleModalVisible(false)}
      />

      <BookingSuccessModal
        visible={Boolean(stripeReturnAppointment)}
        appointment={stripeReturnAppointment}
        onClose={() => {
          setStripeReturnAppointment(null);
          setStripeReturnAppointmentId(null);
        }}
      />
    </SafeAreaView>
  );
}

export default function App() {
  const [splashDone, setSplashDone] = useState(false);
  const [openingNoticeDone, setOpeningNoticeDone] = useState(false);

  useEffect(() => {
    if (Platform.OS === 'web' || __DEV__) return;
    let active = true;
    (async () => {
      try {
        const result = await Updates.checkForUpdateAsync();
        if (active && result.isAvailable) {
          await Updates.fetchUpdateAsync();
          if (active) {
            await Updates.reloadAsync();
          }
        }
      } catch {
        // Ignora silenciosamente se estiver offline ou em ambiente sem expo-updates nativo
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  return (
    <AppProvider>
      <View style={styles.appRoot}>
        <MainScreen />
        {!splashDone && (
          <View style={styles.splashOverlay}>
            <SplashScreen onFinished={() => setSplashDone(true)} />
          </View>
        )}
        {splashDone && !openingNoticeDone && (
          <View style={styles.splashOverlay}>
            <OpeningNoticeOverlay
              durationMs={5000}
              onFinished={() => setOpeningNoticeDone(true)}
            />
          </View>
        )}
      </View>
    </AppProvider>
  );
}

const styles = StyleSheet.create({
  appRoot: {
    flex: 1,
    minHeight: 0,
    backgroundColor: '#0D0D11',
  },
  splashOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 9999,
  },
  safeArea: {
    flex: 1,
    minHeight: 0,
    backgroundColor: '#0D0D11',
  },
  mainBody: {
    flex: 1,
    minHeight: 0,
  },
  notificationBanner: {
    marginHorizontal: 16,
    marginTop: 8,
    marginBottom: 4,
    padding: 12,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 5,
    zIndex: 999,
  },
  bannerBarber: {
    backgroundColor: '#202029',
    borderColor: '#D4AF37',
  },
  bannerBeauty: {
    backgroundColor: '#FFF8F0',
    borderColor: '#E6D5AC',
  },
  bannerTitle: {
    color: '#D4AF37',
    fontSize: 13,
    fontWeight: '900',
    marginBottom: 2,
  },
  bannerMessage: {
    color: '#F3F4F6',
    fontSize: 12,
    lineHeight: 16,
  },
  bannerCloseBtn: {
    padding: 6,
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: 14,
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bannerCloseText: {
    color: '#A1A1AA',
    fontSize: 12,
    fontWeight: '800',
  },
});
