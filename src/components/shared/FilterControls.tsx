type FilterOption = { label: string; value: string };
type FilterControlsProps = { label: string; value: string; options: FilterOption[]; onChange: (value: string) => void };

export function FilterControls({ label, value, options, onChange }: FilterControlsProps) {
  return <label className="flex h-11 items-center gap-2 rounded-lg border border-[#dfdfd5] bg-[#fcfbf7] px-3 text-sm text-[#747a70] shadow-sm">
    <span className="shrink-0">{label}</span>
    <select aria-label={label} className="min-w-0 flex-1 cursor-pointer bg-transparent font-medium text-ink outline-none" onChange={(event) => onChange(event.target.value)} value={value}>
      {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
  </label>;
}
