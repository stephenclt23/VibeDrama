import { CUSTOM_OPTION_LABEL } from '../types';

interface PresetSelectWithCustomProps {
  label: string;
  options: readonly string[];
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  selectClassName?: string;
  inputClassName?: string;
}

const DEFAULT_CONTROL_CLASS =
  'w-full rounded-lg border border-slate-300/80 bg-[#F8F9FB] px-3 py-2 text-sm text-slate-900 focus:border-[#E5A93B] focus:outline-none dark:border-white/10 dark:bg-[#0B0D10] dark:text-slate-100';

export function PresetSelectWithCustom({
  label,
  options,
  value,
  onChange,
  placeholder = '請輸入自定義內容…',
  selectClassName = DEFAULT_CONTROL_CLASS,
  inputClassName = DEFAULT_CONTROL_CLASS,
}: PresetSelectWithCustomProps) {
  const nonCustomOptions = options.filter((opt) => opt !== CUSTOM_OPTION_LABEL);
  const isCustomSelected =
    value === CUSTOM_OPTION_LABEL || (value !== '' && !nonCustomOptions.includes(value));
  const selectValue = isCustomSelected ? CUSTOM_OPTION_LABEL : value;
  const customText = value === CUSTOM_OPTION_LABEL ? '' : value;

  return (
    <div className="space-y-1.5">
      <label className="block text-xs text-slate-600 dark:text-slate-400">{label}</label>
      <select
        value={selectValue}
        onChange={(e) => {
          const picked = e.target.value;
          if (picked === CUSTOM_OPTION_LABEL) {
            onChange(CUSTOM_OPTION_LABEL);
          } else {
            onChange(picked);
          }
        }}
        className={selectClassName}
      >
        {options.map((opt) => (
          <option key={opt} value={opt}>
            {opt}
          </option>
        ))}
      </select>
      {isCustomSelected && (
        <input
          type="text"
          value={customText}
          onChange={(e) => onChange(e.target.value || CUSTOM_OPTION_LABEL)}
          placeholder={placeholder}
          className={inputClassName}
        />
      )}
    </div>
  );
}
