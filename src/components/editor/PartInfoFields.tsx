import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { parseTags, type PartInfo } from '../../utils/libraryInfo';

interface Props {
  info: PartInfo;
  onChange: (info: PartInfo) => void;
  /** Values already used in the library, offered while typing. */
  known?: { categories: string[]; manufacturers: string[] };
}

const input = 'w-full bg-black/20 border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white focus:border-paprika/50 outline-none';
const label = 'block text-xs font-bold text-zinc-400 uppercase tracking-widest mb-2';

/** Category, manufacturer and tags of a part. */
export function PartInfoFields({ info, onChange, known }: Props) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <div className="flex flex-col gap-4" data-testid="part-info">
      <div>
        <label className={label} htmlFor={`${id}c`}>{t('partInfo.category')}</label>
        <input id={`${id}c`} className={input} list={`${id}cl`} value={info.category ?? ''} onChange={e => onChange({ ...info, category: e.target.value })} placeholder={t('partInfo.categoryPlaceholder')} />
        <datalist id={`${id}cl`}>{known?.categories.map(v => <option key={v} value={v} />)}</datalist>
      </div>
      <div>
        <label className={label} htmlFor={`${id}m`}>{t('partInfo.manufacturer')}</label>
        <input id={`${id}m`} className={input} list={`${id}ml`} value={info.manufacturer ?? ''} onChange={e => onChange({ ...info, manufacturer: e.target.value })} placeholder={t('partInfo.manufacturerPlaceholder')} />
        <datalist id={`${id}ml`}>{known?.manufacturers.map(v => <option key={v} value={v} />)}</datalist>
      </div>
      <div>
        <label className={label} htmlFor={`${id}t`}>{t('partInfo.tags')}</label>
        <TagsInput id={`${id}t`} tags={info.tags ?? []} onChange={tags => onChange({ ...info, tags })} />
        <p className="mt-1 text-xs text-zinc-500">{t('partInfo.tagsHint')}</p>
      </div>
    </div>
  );
}

/** Typed as free text; kept as a list. The text is only cleaned up when the field is left. */
function TagsInput({ id, tags, onChange }: { id: string; tags: string[]; onChange: (tags: string[]) => void }) {
  const { t } = useTranslation();
  const [text, setText] = useState(tags.join(', '));
  return <input id={id} className={input} value={text} placeholder={t('partInfo.tagsPlaceholder')} onChange={e => { setText(e.target.value); onChange(parseTags(e.target.value)); }} onBlur={() => setText(tags.join(', '))} />;
}
