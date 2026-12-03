"use client";

import { FormEvent, useState } from "react";
import { DateField } from "./DateField";
import { GuestPicker } from "./GuestPicker";
import { SearchSubmitButton } from "./FieldBox";
import { MaterialIcon } from "@/components/ui/MaterialIcon";

export function UmrahSearchPanel() {
  const [packageType, setPackageType] = useState("economy");
  const [date, setDate] = useState("");
  const [guests, setGuests] = useState({ adults: 2, children: 0 });
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    await new Promise((r) => setTimeout(r, 600));
    setLoading(false);
    console.info("Umrah search (mock)", { packageType, date, guests });
  };

  return (
    <form className="space-y-4" onSubmit={onSubmit}>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 lg:[grid-template-columns:1.4fr_1fr_1fr_150px]">
        <label className="relative flex items-center h-[67px] pl-11 pr-4 bg-white border border-[#d8dce3] rounded-lg hover:bg-[#f2f4f7] hover:border-[#98a2b3] focus-within:border-[#1570ef] focus-within:bg-white transition-colors duration-200">
          <MaterialIcon
            name="mosque"
            className="absolute left-3 top-1/2 -translate-y-1/2 !text-[20px] text-[#475467]"
          />
          <div className="flex-1 min-w-0">
            <div className="text-[11px] font-medium text-[#667085] leading-none mb-0.5">Package</div>
            <select
              className="w-full border-0 outline-none text-[14px] font-medium text-[#344054] bg-transparent"
              value={packageType}
              onChange={(e) => setPackageType(e.target.value)}
            >
              <option value="economy">Economy</option>
              <option value="premium">Premium</option>
              <option value="family">Family</option>
              <option value="ramadan">Ramadan Special</option>
            </select>
          </div>
        </label>
        <DateField label="Travel date" value={date} onChange={setDate} />
        <GuestPicker adults={guests.adults} childCount={guests.children} onChange={setGuests} />
        <SearchSubmitButton loading={loading} />
      </div>
    </form>
  );
}
