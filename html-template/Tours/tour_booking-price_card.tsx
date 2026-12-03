import React, { useState } from 'react';
import { 
  Flame, 
  Clock, 
  Calendar, 
  User, 
  Plus, 
  Minus, 
  ChevronDown, 
  CheckCircle, 
  ShieldCheck, 
  ShoppingCart, 
  CreditCard, 
  Info,
  Users,
  Baby
} from 'lucide-react';

export default function TourBookingCard() {
  const [adults, setAdults] = useState(1);
  const [children, setChildren] = useState(0);
  const [selectedDate, setSelectedDate] = useState('');
  const [isExtrasOpen, setIsExtrasOpen] = useState(false);
  const [isBreakdownOpen, setIsBreakdownOpen] = useState(false);

  const adultPrice = 160;
  const childPrice = 110;
  const totalAmount = adults * adultPrice + children * childPrice;

  return (
    <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4 font-sans antialiased text-slate-800">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-xl border border-slate-200 overflow-hidden relative">
        
        {/* Top Header Section */}
        <div className="p-5 pb-4 border-b border-slate-100">
          <div className="flex items-center justify-between mb-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-amber-50 text-amber-700 text-xs font-semibold rounded-full border border-amber-200/60 shadow-sm">
              <Flame className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
              BEST VALUE
            </span>
            <span className="flex items-center gap-1.5 text-slate-500 text-xs font-medium">
              <Clock className="w-3.5 h-3.5" />
              1 Day
            </span>
          </div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Cairo Pyramids & Sphinx Tour
          </h1>
        </div>

        {/* REDESIGNED: Adult & Child Price Cards at the Top */}
        <div className="px-5 py-4 bg-gradient-to-b from-slate-50/80 to-white border-b border-slate-100">
          <div className="grid grid-cols-2 gap-3">
            
            {/* Adult Price Card */}
            <div className="relative group bg-white rounded-xl p-3 border border-slate-200/80 shadow-sm hover:border-blue-300 transition-all duration-200 flex flex-col justify-between overflow-hidden">
              <div className="absolute top-0 right-0 w-16 h-16 bg-blue-50 rounded-bl-full -mr-8 -mt-8 pointer-events-none transition-transform group-hover:scale-110"></div>
              <div className="flex items-center gap-2 mb-2 relative z-10">
                <div className="w-7 h-7 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shadow-inner">
                  <User className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-[11px] font-bold text-slate-400 tracking-wider uppercase">ADULT</div>
                  <div className="text-[10px] text-slate-500 font-medium">Age 18+</div>
                </div>
              </div>
              <div className="relative z-10">
                <span className="text-[11px] text-slate-500 font-medium">From </span>
                <span className="text-base font-extrabold text-blue-600">USD 160</span>
              </div>
            </div>

            {/* Child Price Card */}
            <div className="relative group bg-white rounded-xl p-3 border border-slate-200/80 shadow-sm hover:border-indigo-300 transition-all duration-200 flex flex-col justify-between overflow-hidden">
              <div className="absolute top-0 right-0 w-16 h-16 bg-indigo-50 rounded-bl-full -mr-8 -mt-8 pointer-events-none transition-transform group-hover:scale-110"></div>
              <div className="flex items-center gap-2 mb-2 relative z-10">
                <div className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center shadow-inner">
                  <Users className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-[11px] font-bold text-slate-400 tracking-wider uppercase">CHILD</div>
                  <div className="text-[10px] text-slate-500 font-medium">Age 2-17</div>
                </div>
              </div>
              <div className="relative z-10">
                <span className="text-[11px] text-slate-500 font-medium">From </span>
                <span className="text-base font-extrabold text-indigo-600">USD 110</span>
              </div>
            </div>

          </div>
        </div>

        {/* Main Body Form Content */}
        <div className="p-5 space-y-4">
          
          {/* Start Date Section */}
          <div>
            <label className="block text-xs font-bold text-slate-700 tracking-wider uppercase mb-1.5">
              START DATE
            </label>
            <div className="relative">
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-sm text-slate-700 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all shadow-sm"
              />
              <Calendar className="absolute right-3.5 top-3.5 w-5 h-5 text-slate-400 pointer-events-none" />
            </div>
            <p className="text-[11px] text-slate-400 mt-1.5 font-medium">
              Only available departure dates can be chosen.
            </p>
          </div>

          {/* Adults Stepper */}
          <div className="bg-white border border-slate-200/90 rounded-xl p-3.5 flex items-center justify-between shadow-sm">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center">
                <User className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">Adults</h3>
                <p className="text-xs text-slate-500 font-medium">Age 18+ · <span className="text-slate-700 font-semibold">USD 160</span></p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setAdults(Math.max(1, adults - 1))}
                disabled={adults <= 1}
                className="w-8 h-8 rounded-lg border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="w-6 text-center text-sm font-bold text-slate-800">{adults}</span>
              <button
                onClick={() => setAdults(adults + 1)}
                className="w-8 h-8 rounded-lg border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-50 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Children Stepper */}
          <div className="bg-white border border-slate-200/90 rounded-xl p-3.5 flex items-center justify-between shadow-sm">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center">
                <Baby className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">Children</h3>
                <p className="text-xs text-slate-500 font-medium">Age 2-17 · <span className="text-slate-700 font-semibold">USD 110</span></p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setChildren(Math.max(0, children - 1))}
                disabled={children <= 0}
                className="w-8 h-8 rounded-lg border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="w-6 text-center text-sm font-bold text-slate-800">{children}</span>
              <button
                onClick={() => setChildren(children + 1)}
                className="w-8 h-8 rounded-lg border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-50 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Add Infant Link */}
          <div>
            <button className="text-blue-600 hover:text-blue-700 text-xs font-bold inline-flex items-center gap-1 transition-colors">
              <Plus className="w-3.5 h-3.5" />
              Add infant
            </button>
          </div>

          {/* Accordion: Add Extras */}
          <div className="border border-slate-200/90 rounded-xl overflow-hidden shadow-sm">
            <button
              onClick={() => setIsExtrasOpen(!isExtrasOpen)}
              className="w-full px-4 py-3.5 bg-white flex items-center justify-between text-left hover:bg-slate-50/50 transition-colors"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-6 h-6 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center">
                  <Plus className="w-3.5 h-3.5" />
                </div>
                <span className="text-sm font-bold text-slate-800">Add Extras</span>
              </div>
              <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform duration-200 ${isExtrasOpen ? 'rotate-180' : ''}`} />
            </button>
            {isExtrasOpen && (
              <div className="px-4 py-3 bg-slate-50 border-t border-slate-200/60 text-xs text-slate-600">
                No extras selected yet. Select optional add-ons during checkout.
              </div>
            )}
          </div>

          {/* Accordion: View Price Breakdown */}
          <div className="border border-slate-200/90 rounded-xl overflow-hidden shadow-sm">
            <button
              onClick={() => setIsBreakdownOpen(!isBreakdownOpen)}
              className="w-full px-4 py-3.5 bg-white flex items-center justify-between text-left hover:bg-slate-50/50 transition-colors"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-6 h-6 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center">
                  <CreditCard className="w-3.5 h-3.5" />
                </div>
                <span className="text-sm font-bold text-slate-800">View Price Breakdown</span>
              </div>
              <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform duration-200 ${isBreakdownOpen ? 'rotate-180' : ''}`} />
            </button>
            {isBreakdownOpen && (
              <div className="px-4 py-3 bg-slate-50 border-t border-slate-200/60 text-xs space-y-1.5 text-slate-600">
                <div className="flex justify-between">
                  <span>{adults}x Adult(s) (USD 160)</span>
                  <span className="font-semibold">USD {adults * adultPrice}</span>
                </div>
                {children > 0 && (
                  <div className="flex justify-between">
                    <span>{children}x Child(ren) (USD 110)</span>
                    <span className="font-semibold">USD {children * childPrice}</span>
                  </div>
                )}
              </div>
            )}
          </div>

        </div>

        {/* Total Amount & Actions Section */}
        <div className="px-5 pt-3 pb-5 bg-white border-t border-slate-100">
          <div className="flex items-center justify-between mb-4">
            <div>
              <span className="block text-[11px] font-bold text-slate-400 tracking-wider uppercase">TOTAL AMOUNT</span>
              <span className="text-xs text-slate-500 font-medium">
                {adults} Adult{adults > 1 ? 's' : ''}{children > 0 ? `, ${children} Child${children > 1 ? 'ren' : ''}` : ''}
              </span>
            </div>
            <div className="text-xl font-extrabold text-slate-900 tracking-tight">
              USD {totalAmount}.00
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <button className="w-full py-3 px-4 bg-gradient-to-r from-blue-600 to-blue-500 text-white rounded-xl font-bold text-sm shadow-md shadow-blue-500/20 hover:from-blue-700 hover:to-blue-600 transition-all flex items-center justify-center gap-2">
              <Calendar className="w-4 h-4" />
              Book Now
            </button>
            <button className="w-full py-3 px-4 bg-white border border-slate-200 text-slate-700 rounded-xl font-bold text-sm hover:bg-slate-50 transition-all flex items-center justify-center gap-2 shadow-sm">
              <ShoppingCart className="w-4 h-4 text-slate-500" />
              Add to Cart
            </button>
          </div>
        </div>

        {/* Footer Guarantee Section */}
        <div className="bg-[#0B132B] px-5 py-4 text-slate-300 text-xs space-y-3">
          <div className="flex items-center gap-3">
            <CheckCircle className="w-4 h-4 text-emerald-400 flex-shrink-0" />
            <div>
              <span className="font-bold text-white">Reserve Now, Pay Later</span>
              <p className="text-[11px] text-slate-400">Secure your spot with flexible reservation.</p>
            </div>
          </div>
          <div className="pt-2.5 border-t border-slate-800 flex items-center gap-3">
            <ShieldCheck className="w-4 h-4 text-blue-400 flex-shrink-0" />
            <span className="font-semibold text-slate-200">Free cancellation available</span>
          </div>
        </div>

      </div>
    </div>
  );
}