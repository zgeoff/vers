import { useContext } from 'react';
import invariant from 'tiny-invariant';
import { AddressContext } from './address-context';

export function useAddress() {
  const address = useContext(AddressContext);

  invariant(address, 'a screen reads the address of the app that hosts it');

  return address;
}
