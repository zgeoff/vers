import { useDeviceRead } from './use-device-read';

// the account that is signed in on this device, null when none is, and undefined until it is known
export function useAccountID(): string | null | undefined {
  const query = useDeviceRead({ key: ['readUnsent'], read: (device) => device.readUnsent() });

  return query.data?.accountID;
}
