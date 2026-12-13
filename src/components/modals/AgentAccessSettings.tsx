import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy } from 'lucide-react';

interface Status { enabled: boolean; url: string; token: string; error: string }

/** Desktop only: the switch for agent access and the lines that connect each agent. */
export const AgentAccessSettings = () => {
  const { t } = useTranslation();
  const bridge = (window as any).electron?.agent;
  const [status, setStatus] = useState<Status | null>(null);
  useEffect(() => { bridge?.status().then(setStatus); }, []);
  if (!bridge || !status) return null;

  const auth = `Bearer ${status.token}`;
  const setups = [
    ['Claude Code', `claude mcp add --transport http weave ${status.url} --header "Authorization: ${auth}"`],
    ['Codex (~/.codex/config.toml)', `[mcp_servers.weave]\nurl = "${status.url}"\nhttp_headers = { Authorization = "${auth}" }`],
    ['OpenCode', `opencode mcp add weave --global --url ${status.url} --header "Authorization=${auth}"`],
  ];
  return (
    <div className="space-y-2">
      <label className="flex items-center gap-2 text-sm font-medium">
        <input type="checkbox" checked={status.enabled} onChange={e => bridge.enable(e.target.checked).then(setStatus)} />
        {t('agent.enable')}
      </label>
      <p className="text-xs text-muted-foreground">{t('agent.hint')}</p>
      {status.error && <p role="alert" className="text-xs text-red-500">{t('agent.failed', { error: status.error })}</p>}
      {status.enabled && !status.error && setups.map(([name, code]) => (
        <div key={name} className="space-y-1">
          <div className="flex items-center justify-between text-xs font-semibold">
            {name}
            <button type="button" aria-label={t('agent.copy', { name })} title={t('agent.copy', { name })}
              onClick={() => void navigator.clipboard.writeText(code)} className="rounded p-1 hover:bg-accent">
              <Copy size={13} />
            </button>
          </div>
          <pre className="max-h-20 overflow-auto rounded border border-border bg-muted/40 p-2 text-[11px] whitespace-pre-wrap break-all">{code}</pre>
        </div>
      ))}
    </div>
  );
};
