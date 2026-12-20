import React, { useEffect, useState, useRef } from 'react';
import {
  Animated,
  StyleSheet,
  View,
  Text,
  Image,
  TouchableOpacity,
  Easing,
} from 'react-native';

interface OpeningNoticeOverlayProps {
  onFinished: () => void;
  durationMs?: number;
}

export const OpeningNoticeOverlay: React.FC<OpeningNoticeOverlayProps> = ({
  onFinished,
  durationMs = 5000,
}) => {
  const [fadeAnim] = useState(() => new Animated.Value(0));
  const [progressAnim] = useState(() => new Animated.Value(0));
  const [secondsLeft, setSecondsLeft] = useState(Math.ceil(durationMs / 1000));
  const finishedRef = useRef(false);

  const finishOnce = () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    Animated.timing(fadeAnim, {
      toValue: 0,
      duration: 320,
      easing: Easing.out(Easing.ease),
      useNativeDriver: true,
    }).start(() => {
      onFinished();
    });
  };

  useEffect(() => {
    let mounted = true;

    Animated.timing(fadeAnim, {
      toValue: 1,
      duration: 360,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();

    Animated.timing(progressAnim, {
      toValue: 1,
      duration: durationMs,
      easing: Easing.linear,
      useNativeDriver: false,
    }).start();

    const startTime = Date.now();
    const tickInterval = setInterval(() => {
      if (!mounted) return;
      const elapsed = Date.now() - startTime;
      const rem = Math.max(0, Math.ceil((durationMs - elapsed) / 1000));
      setSecondsLeft(rem);
    }, 250);

    const doneTimer = setTimeout(() => {
      if (!mounted || finishedRef.current) return;
      finishedRef.current = true;
      Animated.timing(fadeAnim, {
        toValue: 0,
        duration: 320,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      }).start(() => {
        if (mounted) onFinished();
      });
    }, durationMs);

    return () => {
      mounted = false;
      clearInterval(tickInterval);
      clearTimeout(doneTimer);
    };
  }, [durationMs, fadeAnim, progressAnim, onFinished]);

  const barWidth = progressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });

  return (
    <Animated.View style={[styles.container, { opacity: fadeAnim }]}>
      <View style={styles.card}>
        <Image
          source={require('../../assets/splash_slice_emblem.png')}
          style={styles.emblem}
          resizeMode="contain"
        />

        <View style={styles.pill}>
          <Text style={styles.pillText}>ALMARE • BARBEARIA &amp; ESTÉTICA</Text>
        </View>

        <Text style={styles.headline}>ABERTURA EM JANEIRO</Text>

        <Text style={styles.subtitle}>
          Estamos a ultimar todos os detalhes do nosso espaço para o receber com a máxima excelência. Brevemente abriremos a agenda de marcações!
        </Text>

        {/* Barra de progresso suave de 5 segundos */}
        <View style={styles.progressTrack}>
          <Animated.View style={[styles.progressFill, { width: barWidth }]} />
        </View>

        <View style={styles.footerRow}>
          <Text style={styles.countdownText}>
            A entrar em {secondsLeft}s...
          </Text>
          <TouchableOpacity onPress={finishOnce} activeOpacity={0.75} style={styles.skipBtn}>
            <Text style={styles.skipBtnText}>Continuar →</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0D0D11',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#15151B',
    borderRadius: 22,
    paddingVertical: 28,
    paddingHorizontal: 22,
    borderWidth: 1.5,
    borderColor: 'rgba(212, 175, 55, 0.55)',
    alignItems: 'center',
    shadowColor: '#D4AF37',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.18,
    shadowRadius: 16,
    elevation: 10,
  },
  emblem: {
    width: 72,
    height: 44,
    marginBottom: 14,
  },
  pill: {
    backgroundColor: 'rgba(212, 175, 55, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.4)',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
    marginBottom: 14,
  },
  pillText: {
    color: '#F3E5AB',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.5,
  },
  headline: {
    color: '#D4AF37',
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: 1.4,
    textAlign: 'center',
    marginBottom: 10,
  },
  subtitle: {
    color: '#D1D5DB',
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 22,
  },
  progressTrack: {
    width: '100%',
    height: 4,
    borderRadius: 4,
    backgroundColor: '#272732',
    overflow: 'hidden',
    marginBottom: 12,
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#D4AF37',
    borderRadius: 4,
  },
  footerRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  countdownText: {
    color: '#9CA3AF',
    fontSize: 11.5,
    fontWeight: '600',
  },
  skipBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: 'rgba(212, 175, 55, 0.12)',
  },
  skipBtnText: {
    color: '#D4AF37',
    fontSize: 11.5,
    fontWeight: '800',
  },
});
