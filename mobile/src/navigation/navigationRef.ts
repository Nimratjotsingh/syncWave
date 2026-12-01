import { createNavigationContainerRef } from '@react-navigation/native';
import type { RootStackParamList } from './types';

export const navigationRef = createNavigationContainerRef<RootStackParamList>();

export function navigate<Name extends keyof RootStackParamList>(
  name: Name,
  params?: RootStackParamList[Name],
): void {
  if (!navigationRef.isReady()) return;
  const navigateFn = navigationRef.navigate as unknown as (
    screen: Name,
    params?: RootStackParamList[Name],
  ) => void;
  navigateFn(name, params);
}

export function openRoom(roomId: string): void {
  navigate('WatchParty', { roomId });
}
