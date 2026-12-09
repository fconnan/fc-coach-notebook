import { browser } from '$app/environment';
import { pushState, replaceState } from '$app/navigation';
import { page } from '$app/stores';
import { addressPath, parseAddress, type AddressTarget } from './addressPath';

export { addressPath, parseAddress, type AddressTarget } from './addressPath';

type AddressReader = () => AddressTarget;
type AddressGo = (target: AddressTarget) => Promise<void>;

let readAddress: AddressReader | null = null;
let goAddress: AddressGo | null = null;
let applying = false;
let installed = false;
let armed = false;

export function bindAddress(read: AddressReader, go: AddressGo) {
  readAddress = read;
  goAddress = go;
}

export function currentAddress(): string {
  return readAddress ? addressPath(readAddress()) : '/';
}

export function publishAddress(mode: 'push' | 'replace' = 'push') {
  if (!browser || applying || !readAddress) return;
  const path = addressPath(readAddress());
  if (path === location.pathname) return;
  const url = path + location.search + location.hash;
  if (mode === 'replace') replaceState(url, {});
  else pushState(url, {});
}

export async function followAddress(pathname = browser ? location.pathname : '/', mode: 'url' | 'fill' | 'disk' = 'url') {
  if (!browser || !readAddress || !goAddress || applying) return;
  const target = parseAddress(pathname);
  if (!target) return;
  const current = addressPath(readAddress());
  if (mode === 'fill' && (pathname === '/' || pathname === '')) {
    if (current !== '/') publishAddress('replace');
    return;
  }
  if (mode !== 'disk' && current === pathname) return;
  applying = true;
  try {
    await goAddress(target);
  } finally {
    applying = false;
    publishAddress('replace');
  }
}

export function armAddress() {
  armed = true;
}

export function installAddress() {
  if (!browser || installed) return;
  installed = true;
  page.subscribe(() => {
    if (!armed || applying || !readAddress) return;
    // pushState notifies this store without updating page.url, so the browser
    // location is the address that just changed.
    const pathname = location.pathname;
    if (pathname === addressPath(readAddress())) return;
    void followAddress(pathname);
  });
}
