import React, { useState } from 'react';
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Pressable,
} from 'react-native';
import { useApp } from '../context/AppContext';
import { INITIAL_ROLE_PINS } from '../constants/mockData';
import { signInWithServerPin } from '../services/firebaseService';

interface PinAccessModalProps {
  visible: boolean;
  onClose: () => void;
}

export const PinAccessModal: React.FC<PinAccessModalProps> = ({ visible, onClose }) => {
  const { config, setRole, setActiveBranch, staff, setCurrentStaffId } = useApp();
  const [pin, setPin] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [successMsg, setSuccessMsg] = useState<string>('');
  const [verifying, setVerifying] = useState<boolean>(false);
  const [prevVisible, setPrevVisible] = useState<boolean>(visible);

  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (visible) {
      setPin('');
      setErrorMsg('');
      setSuccessMsg('');
      setVerifying(false);
    }
  }

  const handleKeyPress = (num: string) => {
    if (verifying) return;
    if (pin.length < 4) {
      const nextPin = pin + num;
      setPin(nextPin);
      setErrorMsg('');

      if (nextPin.length === 4) {
        verifyPin(nextPin);
      }
    }
  };

  const handleBackspace = () => {
    if (verifying) return;
    if (pin.length > 0) {
      setPin(prev => prev.slice(0, -1));
      setErrorMsg('');
    }
  };

  const handleClear = () => {
    if (verifying) return;
    setPin('');
    setErrorMsg('');
  };

  const verifyPinLocalFallback = (enteredPin: string) => {
    const matchedStaff = staff.find(s => s.pin === enteredPin);
    if (matchedStaff) {
      setSuccessMsg(`Bem-vindo, ${matchedStaff.name}!`);
      setTimeout(() => {
        setCurrentStaffId(matchedStaff.id);
        setActiveBranch(matchedStaff.branch);
        setRole('staff');
        onClose();
      }, 450);
      return;
    }

    const pins = config.pins || INITIAL_ROLE_PINS;
    if (enteredPin === pins.adminPin) {
      setSuccessMsg('Acesso concedido: Administrador');
      setTimeout(() => {
        setCurrentStaffId(null);
        setRole('admin');
        onClose();
      }, 450);
    } else if (enteredPin === pins.gestorBarberPin) {
      setSuccessMsg(`Bem-vindo, ${config.gestorBarberProfile?.name || 'Gestor Barber'}!`);
      setTimeout(() => {
        setCurrentStaffId(null);
        setActiveBranch('barber');
        setRole('gestor_barber');
        onClose();
      }, 450);
    } else if (enteredPin === pins.gestorBeautyPin) {
      setSuccessMsg(`Bem-vinda, ${config.gestorBeautyProfile?.name || 'Gestor Beauty'}!`);
      setTimeout(() => {
        setCurrentStaffId(null);
        setActiveBranch('beauty');
        setRole('gestor_beauty');
        onClose();
      }, 450);
    } else if (enteredPin === pins.staffPin) {
      setSuccessMsg('Acesso concedido: Equipa Almare');
      setTimeout(() => {
        setCurrentStaffId(null);
        setRole('staff');
        onClose();
      }, 450);
    } else {
      setErrorMsg('PIN incorreto. Tente novamente.');
      setTimeout(() => {
        setPin('');
      }, 600);
    }
  };

  const verifyPin = async (enteredPin: string) => {
    setVerifying(true);
    setErrorMsg('');
    const result = await signInWithServerPin(enteredPin, config.paymentApiBaseUrl);
    setVerifying(false);

    if (!result.ok || !result.role) {
      // Se as Cloud Functions ainda não estiverem publicadas (plano Spark), usa fallback local
      if (result.error?.includes('Sem ligação ao servidor')) {
        verifyPinLocalFallback(enteredPin);
        return;
      }
      setErrorMsg(result.error || 'PIN incorreto. Tente novamente.');
      setTimeout(() => {
        setPin('');
      }, 600);
      return;
    }

    if (result.role === 'staff' && result.staffId) {
      setSuccessMsg(`Bem-vindo, ${result.displayName || 'Equipa Almare'}!`);
      setTimeout(() => {
        setCurrentStaffId(result.staffId || null);
        if (result.branch) setActiveBranch(result.branch);
        setRole('staff');
        onClose();
      }, 450);
    } else if (result.role === 'admin') {
      setSuccessMsg('Acesso concedido: Administrador');
      setTimeout(() => {
        setCurrentStaffId(null);
        setRole('admin');
        onClose();
      }, 450);
    } else if (result.role === 'gestor_barber') {
      setSuccessMsg(`Bem-vindo, ${result.displayName || config.gestorBarberProfile?.name || 'Gestor Barber'}!`);
      setTimeout(() => {
        setCurrentStaffId(null);
        setActiveBranch('barber');
        setRole('gestor_barber');
        onClose();
      }, 450);
    } else if (result.role === 'gestor_beauty') {
      setSuccessMsg(`Bem-vinda, ${result.displayName || config.gestorBeautyProfile?.name || 'Gestor Beauty'}!`);
      setTimeout(() => {
        setCurrentStaffId(null);
        setActiveBranch('beauty');
        setRole('gestor_beauty');
        onClose();
      }, 450);
    } else {
      setSuccessMsg('Acesso concedido: Equipa Almare');
      setTimeout(() => {
        setCurrentStaffId(null);
        setRole('staff');
        onClose();
      }, 450);
    }
  };

  if (!visible) return null;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={[styles.modalCard, { maxHeight: '92%', flexShrink: 1 }]}>
          <ScrollView
            style={{ width: '100%', flexShrink: 1 }}
            contentContainerStyle={{ alignItems: 'center' }}
            showsVerticalScrollIndicator={true}
          >
          {/* Header */}
          <View style={styles.header}>
            <Text style={styles.title}>ÁREA PROFISSIONAL</Text>
            <Text style={styles.subtitle}>
              Introduza o PIN de 4 dígitos para aceder ao portal da equipa.
            </Text>
          </View>

          {/* Dots Indicator */}
          <View style={styles.dotsRow}>
            {[0, 1, 2, 3].map(idx => {
              const isFilled = pin.length > idx;
              return (
                <View
                  key={idx}
                  style={[
                    styles.dot,
                    isFilled && styles.dotFilled,
                    errorMsg ? styles.dotError : null,
                    successMsg ? styles.dotSuccess : null,
                  ]}
                />
              );
            })}
          </View>

          {/* Feedback messages */}
          {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}
          {successMsg ? <Text style={styles.successText}>{successMsg}</Text> : null}
          {!errorMsg && !successMsg ? <View style={{ height: 20 }} /> : null}

          {/* Numeric Keypad */}
          <View style={styles.keypad}>
            {[
              ['1', '2', '3'],
              ['4', '5', '6'],
              ['7', '8', '9'],
              ['C', '0', '⌫'],
            ].map((row, rIdx) => (
              <View key={rIdx} style={styles.keypadRow}>
                {row.map(k => {
                  const isAction = k === 'C' || k === '⌫';
                  return (
                    <TouchableOpacity
                      key={k}
                      style={[styles.keyBtn, isAction && styles.keyBtnAction]}
                      onPress={() => {
                        if (k === 'C') handleClear();
                        else if (k === '⌫') handleBackspace();
                        else handleKeyPress(k);
                      }}
                      activeOpacity={0.6}
                    >
                      <Text style={[styles.keyText, isAction && styles.keyTextAction]}>
                        {k}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            ))}
          </View>

          {/* Cancel button */}
          <TouchableOpacity style={styles.cancelBtn} onPress={onClose} activeOpacity={0.8}>
            <Text style={styles.cancelBtnText}>Voltar ao Modo Cliente</Text>
          </TouchableOpacity>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.78)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#13131A',
    borderRadius: 20,
    padding: 24,
    borderWidth: 1,
    borderColor: '#2A2A38',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.5,
    shadowRadius: 15,
    elevation: 10,
  },
  header: {
    alignItems: 'center',
    marginBottom: 20,
  },
  title: {
    fontSize: 16,
    fontWeight: '900',
    color: '#E2B755',
    letterSpacing: 2,
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 12,
    color: '#9CA3AF',
    textAlign: 'center',
    lineHeight: 18,
    paddingHorizontal: 10,
  },
  dotsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
    gap: 16,
  },
  dot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: '#4B5563',
    backgroundColor: 'transparent',
  },
  dotFilled: {
    backgroundColor: '#E2B755',
    borderColor: '#E2B755',
    transform: [{ scale: 1.1 }],
  },
  dotError: {
    backgroundColor: '#EF4444',
    borderColor: '#EF4444',
  },
  dotSuccess: {
    backgroundColor: '#10B981',
    borderColor: '#10B981',
  },
  errorText: {
    fontSize: 12,
    color: '#EF4444',
    fontWeight: '700',
    marginBottom: 10,
    height: 20,
  },
  successText: {
    fontSize: 12,
    color: '#10B981',
    fontWeight: '700',
    marginBottom: 10,
    height: 20,
  },
  keypad: {
    width: '100%',
    paddingHorizontal: 12,
    marginBottom: 16,
  },
  keypadRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  keyBtn: {
    width: 68,
    height: 56,
    borderRadius: 14,
    backgroundColor: '#1C1C26',
    borderWidth: 1,
    borderColor: '#2E2E3E',
    justifyContent: 'center',
    alignItems: 'center',
  },
  keyBtnAction: {
    backgroundColor: '#171720',
    borderColor: '#262634',
  },
  keyText: {
    fontSize: 20,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  keyTextAction: {
    fontSize: 16,
    color: '#9CA3AF',
  },
  cancelBtn: {
    paddingVertical: 10,
    paddingHorizontal: 20,
  },
  cancelBtnText: {
    color: '#9CA3AF',
    fontSize: 13,
    fontWeight: '600',
  },
});
