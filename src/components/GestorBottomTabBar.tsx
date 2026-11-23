import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform } from 'react-native';
import Svg, { Path, Rect, Circle, Line } from 'react-native-svg';
import { SalonBranch } from '../types';
import { Theme } from '../constants/theme';

export type GestorTabKey = 'agenda' | 'finance' | 'services' | 'staff' | 'clients';

export interface GestorTabMeta {
  key: GestorTabKey;
  label: string;
  headerTitle: string;
  headerSubtitle: (branch: SalonBranch) => string;
}

export const GESTOR_TABS: GestorTabMeta[] = [
  {
    key: 'agenda',
    label: 'Agenda',
    headerTitle: 'Agenda & Marcações',
    headerSubtitle: b =>
      b === 'barber'
        ? 'Controlo diário de marcações e confirmações Barber'
        : 'Controlo diário de marcações e confirmações Beauty',
  },
  {
    key: 'finance',
    label: 'Financeiro',
    headerTitle: 'Painel Financeiro',
    headerSubtitle: b =>
      b === 'barber'
        ? 'Faturação, performance e recibos Almare Barber'
        : 'Faturação, performance e recibos Almare Beauty',
  },
  {
    key: 'services',
    label: 'Serviços',
    headerTitle: 'Catálogo de Serviços',
    headerSubtitle: b =>
      b === 'barber'
        ? 'Serviços, extras, horários e experiências Barber'
        : 'Serviços, extras, horários e experiências Beauty',
  },
  {
    key: 'staff',
    label: 'Equipa',
    headerTitle: 'Equipa & Horários',
    headerSubtitle: b =>
      b === 'barber'
        ? 'Profissionais, turnos, ausências e PINs Barber'
        : 'Especialistas, turnos, ausências e PINs Beauty',
  },
  {
    key: 'clients',
    label: 'Clientes',
    headerTitle: 'Diretório de Clientes',
    headerSubtitle: b =>
      b === 'barber'
        ? 'Histórico, contactos e fidelização Almare Barber'
        : 'Histórico, contactos e fidelização Almare Beauty',
  },
];

export const getGestorTabMeta = (key: GestorTabKey): GestorTabMeta => {
  return GESTOR_TABS.find(t => t.key === key) || GESTOR_TABS[0];
};

interface GestorBottomTabBarProps {
  branch: SalonBranch;
  activeTab: GestorTabKey;
  onSelectTab: (tab: GestorTabKey) => void;
  pendingNewBookingsCount?: number;
}

const TabIcon: React.FC<{
  tab: GestorTabKey;
  branch: SalonBranch;
  color: string;
  active: boolean;
}> = ({ tab, branch, color, active }) => {
  const strokeWidth = active ? 2.2 : 1.8;

  switch (tab) {
    case 'agenda':
      return (
        <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
          <Rect
            x={3}
            y={4}
            width={18}
            height={17}
            rx={3}
            stroke={color}
            strokeWidth={strokeWidth}
          />
          <Line x1={3} y1={9.5} x2={21} y2={9.5} stroke={color} strokeWidth={strokeWidth} />
          <Line x1={8} y1={2.5} x2={8} y2={6} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" />
          <Line x1={16} y1={2.5} x2={16} y2={6} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" />
          <Circle cx={8.5} cy={14} r={1.2} fill={color} />
          <Circle cx={12} cy={14} r={1.2} fill={color} />
          <Circle cx={15.5} cy={14} r={1.2} fill={color} />
        </Svg>
      );
    case 'finance':
      return (
        <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
          <Path
            d="M4 19.5H20"
            stroke={color}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
          />
          <Rect x={5.5} y={12} width={3} height={7.5} rx={1} stroke={color} strokeWidth={strokeWidth} />
          <Rect x={10.5} y={8} width={3} height={11.5} rx={1} stroke={color} strokeWidth={strokeWidth} />
          <Rect x={15.5} y={4.5} width={3} height={15} rx={1} stroke={color} strokeWidth={strokeWidth} />
        </Svg>
      );
    case 'services':
      if (branch === 'barber') {
        return (
          <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
            <Circle cx={6.5} cy={7} r={2.5} stroke={color} strokeWidth={strokeWidth} />
            <Circle cx={6.5} cy={17} r={2.5} stroke={color} strokeWidth={strokeWidth} />
            <Path
              d="M8.6 8.6L19.5 17.5M19.5 6.5L8.6 15.4"
              stroke={color}
              strokeWidth={strokeWidth}
              strokeLinecap="round"
            />
          </Svg>
        );
      }
      return (
        <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
          <Path
            d="M12 3L13.9 8.6L19.5 10.5L13.9 12.4L12 18L10.1 12.4L4.5 10.5L10.1 8.6L12 3Z"
            stroke={color}
            strokeWidth={strokeWidth}
            strokeLinejoin="round"
          />
          <Path
            d="M18.5 15.5L19.3 17.7L21.5 18.5L19.3 19.3L18.5 21.5L17.7 19.3L15.5 18.5L17.7 17.7L18.5 15.5Z"
            stroke={color}
            strokeWidth={1.6}
            strokeLinejoin="round"
          />
        </Svg>
      );
    case 'staff':
      return (
        <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
          <Circle cx={9} cy={8} r={3.2} stroke={color} strokeWidth={strokeWidth} />
          <Path
            d="M3.5 19.5C3.5 16.4 5.9 14.5 9 14.5C12.1 14.5 14.5 16.4 14.5 19.5"
            stroke={color}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
          />
          <Circle cx={16.5} cy={9} r={2.4} stroke={color} strokeWidth={strokeWidth} />
          <Path
            d="M15.8 14.8C18.2 15 20.5 16.5 20.5 19.5"
            stroke={color}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
          />
        </Svg>
      );
    case 'clients':
      return (
        <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
          <Rect
            x={4.5}
            y={3.5}
            width={15}
            height={17}
            rx={2.5}
            stroke={color}
            strokeWidth={strokeWidth}
          />
          <Circle cx={12} cy={10} r={2.5} stroke={color} strokeWidth={strokeWidth} />
          <Path
            d="M8 16.5C8.5 14.6 10.1 13.8 12 13.8C13.9 13.8 15.5 14.6 16 16.5"
            stroke={color}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
          />
        </Svg>
      );
  }
};

export const GestorBottomTabBar: React.FC<GestorBottomTabBarProps> = ({
  branch,
  activeTab,
  onSelectTab,
  pendingNewBookingsCount = 0,
}) => {
  const isBarber = branch === 'barber';
  const activeColor = isBarber ? Theme.colors.barber.accent : '#996515';
  const inactiveColor = isBarber ? '#8A8A98' : '#7C7266';

  return (
    <View
      style={[
        styles.wrapper,
        isBarber ? styles.wrapperBarber : styles.wrapperBeauty,
      ]}
    >
      <View style={styles.row}>
        {GESTOR_TABS.map(tab => {
          const isActive = activeTab === tab.key;
          const color = isActive ? activeColor : inactiveColor;
          const showBadge = tab.key === 'agenda' && pendingNewBookingsCount > 0;

          return (
            <TouchableOpacity
              key={tab.key}
              style={[
                styles.tabItem,
                isActive && (isBarber ? styles.tabItemActiveBarber : styles.tabItemActiveBeauty),
              ]}
              onPress={() => onSelectTab(tab.key)}
              activeOpacity={0.75}
              accessibilityRole="tab"
              accessibilityState={{ selected: isActive }}
              accessibilityLabel={tab.label}
            >
              {isActive && (
                <View
                  style={[
                    styles.activeTopIndicator,
                    { backgroundColor: activeColor },
                  ]}
                />
              )}

              <View style={styles.iconWrap}>
                <TabIcon tab={tab.key} branch={branch} color={color} active={isActive} />
                {showBadge && (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>
                      {pendingNewBookingsCount > 99 ? '99+' : pendingNewBookingsCount}
                    </Text>
                  </View>
                )}
              </View>

              <Text
                style={[
                  styles.label,
                  { color },
                  isActive && styles.labelActive,
                ]}
                numberOfLines={1}
              >
                {tab.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    borderTopWidth: 1,
    paddingTop: 6,
    paddingBottom: Platform.OS === 'ios' ? 10 : Platform.OS === 'android' ? 12 : 10,
    paddingHorizontal: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.14,
    shadowRadius: 10,
    elevation: 12,
  },
  wrapperBarber: {
    backgroundColor: '#131318',
    borderTopColor: '#2B2516',
  },
  wrapperBeauty: {
    backgroundColor: '#FFFDF8',
    borderTopColor: '#E6D5AC',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    paddingHorizontal: 2,
    borderRadius: 12,
    position: 'relative',
    minHeight: 54,
  },
  tabItemActiveBarber: {
    backgroundColor: 'rgba(212, 175, 55, 0.12)',
  },
  tabItemActiveBeauty: {
    backgroundColor: 'rgba(212, 175, 55, 0.16)',
  },
  activeTopIndicator: {
    position: 'absolute',
    top: 0,
    width: 26,
    height: 2.5,
    borderRadius: 2,
  },
  iconWrap: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 3,
  },
  badge: {
    position: 'absolute',
    top: -6,
    right: -12,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: '#EF4444',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 9.5,
    fontWeight: '900',
  },
  label: {
    fontSize: 10.5,
    fontWeight: '600',
    letterSpacing: 0.1,
  },
  labelActive: {
    fontWeight: '800',
  },
});
