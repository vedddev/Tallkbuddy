import { languages, type Language, type SourceLanguage } from '../lib/types'
import { languageRegistry } from '../lib/languageRegistry'
import { CustomSelect } from './ui/CustomSelect'

type Props = {
  label: string
  value: SourceLanguage
  onChange: (language: SourceLanguage) => void
  allowAuto?: boolean
  disabled?: boolean
  id: string
}

export function LanguageSelect({ label, value, onChange, allowAuto = false, disabled, id }: Props) {
  const selectLanguage = (code: string) => {
    if (code === 'auto' && allowAuto) onChange('auto')
    else if (languages.some((item) => item.code === code)) onChange(code as Language)
  }

  return <CustomSelect id={id} label={label} value={value} onChange={selectLanguage} disabled={disabled} options={[
    ...(allowAuto ? [{ value: 'auto', label: 'Detect automatically' }] : []),
    ...languageRegistry.map((language) => ({ value: language.code, label: `${language.name} · ${language.native}${language.api_enabled ? '' : ' (planned)'}`, disabled: !language.api_enabled })),
  ]} />
}
