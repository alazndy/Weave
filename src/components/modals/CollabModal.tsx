import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PremiumModal } from '../ui/PremiumModal';
import type { CollabError, CollabStatus, Peer } from '../../collab/useCollab';

interface Props {
  status: CollabStatus;
  peers: Peer[];
  info: { addresses: string[]; port: number; code: string } | null;
  onHost: (name: string) => Promise<CollabError | null>;
  onJoin: (address: string, code: string, name: string) => Promise<CollabError | null>;
  onLeave: () => void;
  onClose: () => void;
}

const NAME_KEY = 'weave.collabName';

export function CollabModal({ status, peers, info, onHost, onJoin, onLeave, onClose }: Props) {
  const { t } = useTranslation();
  const [name, setName] = useState(() => localStorage.getItem(NAME_KEY) ?? '');
  const [address, setAddress] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<CollabError | null>(null);
  const [busy, setBusy] = useState(false);
  const active = status === 'hosting' || status === 'joined';

  const run = async (action: () => Promise<CollabError | null>) => {
    localStorage.setItem(NAME_KEY, name);
    setBusy(true);
    setError(await action());
    setBusy(false);
  };
  const field = 'w-full rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-sm text-white outline-none focus:border-teal-500/50';
  const button = 'rounded-lg bg-white/10 px-4 py-2 text-sm font-bold text-white hover:bg-white/20 disabled:opacity-40';
  const box = 'flex flex-col gap-3 rounded-2xl border border-white/5 bg-white/5 p-4';

  return (
    <PremiumModal isOpen title={t('collab.title')} onClose={onClose} width="max-w-xl">
      <div className="flex flex-col gap-4" data-testid="collab-modal">
        {status === 'lost' && <p role="alert" className="rounded-lg bg-amber-500/15 p-3 text-sm text-amber-200">{t('collab.lost')}</p>}
        {error && <p role="alert" className="rounded-lg bg-red-500/15 p-3 text-sm text-red-200">{t(`collab.error.${error}`)}</p>}

        {!active && (
          <label className="flex flex-col gap-1 text-xs font-bold uppercase tracking-wider text-zinc-400">
            {t('collab.name')}
            <input aria-label={t('collab.name')} value={name} onChange={e => setName(e.target.value)} placeholder={t('collab.namePlaceholder')} className={`${field} normal-case`} />
          </label>
        )}

        {status === 'hosting' && info && (
          <div className={box}>
            <p className="text-sm font-bold text-white">{t('collab.hosting')}</p>
            <p className="text-xs text-zinc-400">{t('collab.hostHint')}</p>
            <div data-testid="collab-address" className="flex flex-col gap-1 font-mono text-lg text-white">
              {info.addresses.length ? info.addresses.map(a => <span key={a}>{a}:{info.port}</span>) : <span>{t('collab.noNetwork')}</span>}
            </div>
            <p className="text-xs text-zinc-400">{t('collab.code')}</p>
            <p data-testid="collab-code" className="font-mono text-3xl tracking-[0.3em] text-teal-300">{info.code}</p>
          </div>
        )}

        {active && (
          <div className={box}>
            <p className="text-sm font-bold text-white">{t('collab.people', { count: peers.length })}</p>
            <ul data-testid="collab-peers" className="flex flex-col gap-1 text-sm text-zinc-200">
              {peers.map(p => (
                <li key={p.id} className="flex items-center gap-2"><span className="h-3 w-3 rounded-full" style={{ background: p.color }} aria-hidden />{p.name}{p.host ? ` (${t('collab.host')})` : ''}</li>
              ))}
            </ul>
            <div><button type="button" className={button} onClick={onLeave}>{t(status === 'hosting' ? 'collab.end' : 'collab.leave')}</button></div>
            <p className="text-xs text-zinc-500">{t('collab.undoOff')}</p>
          </div>
        )}

        {!active && (
          <>
            <div className={box}>
              <p className="text-sm font-bold text-white">{t('collab.startTitle')}</p>
              <p className="text-xs text-zinc-400">{t('collab.startHint')}</p>
              <div><button type="button" className={button} disabled={busy || status === 'connecting'} onClick={() => run(() => onHost(name.trim() || t('collab.defaultName')))}>{t('collab.start')}</button></div>
            </div>
            <div className={box}>
              <p className="text-sm font-bold text-white">{t('collab.joinTitle')}</p>
              <p className="text-xs text-zinc-400">{t('collab.joinHint')}</p>
              <input aria-label={t('collab.address')} placeholder="192.168.1.20:4577" value={address} onChange={e => setAddress(e.target.value)} className={field} />
              <input aria-label={t('collab.code')} placeholder="000000" inputMode="numeric" maxLength={6} value={code} onChange={e => setCode(e.target.value)} className={field} />
              <div><button type="button" className={button} disabled={busy || status === 'connecting' || !address.trim() || code.length !== 6} onClick={() => run(() => onJoin(address, code, name.trim() || t('collab.defaultName')))}>{t('collab.join')}</button></div>
            </div>
            <p className="text-xs text-zinc-500">{t('collab.network')}</p>
          </>
        )}
      </div>
    </PremiumModal>
  );
}
