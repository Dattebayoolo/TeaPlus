import tls from 'node:tls';

/**
 * Node trusts its own certificate bundle, not the Windows store.
 * A corporate proxy’s inspection certificate is in the system store, so
 * GitHub looks self-signed until those certificates are added here.
 */
type TlsWithStore = typeof tls & {
  getCACertificates?: (type?: 'default' | 'system' | 'bundled' | 'extra') => string[];
  setDefaultCACertificates?: (certs: readonly string[]) => void;
};

const api = tls as TlsWithStore;

if (typeof api.getCACertificates === 'function' && typeof api.setDefaultCACertificates === 'function') {
  const merged = new Set<string>([
    ...api.getCACertificates('default'),
    ...api.getCACertificates('system'),
  ]);
  api.setDefaultCACertificates([...merged]);
}
