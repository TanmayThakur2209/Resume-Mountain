import { Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";

type SearchInputProps = { value: string; onChange: (value: string) => void; placeholder?: string; label?: string };

export function SearchInput({ value, onChange, placeholder = "Search", label = "Search records" }: SearchInputProps) {
  return <label className="flex h-11 min-w-0 items-center gap-2.5 rounded-lg border border-[#dfdfd5] bg-[#fcfbf7] px-3 text-[#798174] shadow-sm focus-within:border-sage focus-within:ring-2 focus-within:ring-sage/20">
    <Search aria-hidden="true" className="shrink-0" size={17} />
    <input aria-label={label} className="w-full min-w-0 bg-transparent text-sm text-ink outline-none placeholder:text-[#959a90]" onChange={(event) => onChange(event.target.value)} placeholder={placeholder} type="search" value={value} />
    {value && <Button aria-label="Clear search" className="size-7 text-muted-foreground" onClick={() => onChange("")} size="icon" type="button" variant="ghost"><X size={15} /></Button>}
  </label>;
}
