"use client";

import Image from "next/image";
import Link from "next/link";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { transfersCatalog } from "@/data/mock/transfers";
import { transferDetailHref } from "@/lib/transfers/paths";
import { formatMoney } from "@/lib/transfers/pricing";

export function TransfersPopularCarousel() {
  const items = transfersCatalog.filter((v) => v.featured).slice(0, 8);

  return (
    <section className="fs">
      <div className="container">
        <div className="fs-head">
          <h2 className="fs-title">
            <MaterialIcon name="airport_shuttle" className="text-primary !text-[1.4rem]" />
            Popular transfers
          </h2>
          <Link className="fs-more" href="/transfers/search">
            View all
          </Link>
        </div>
        <div className="fs-track">
          {items.map((v) => (
            <Link
              key={v.id}
              href={transferDetailHref(v.slug)}
              className="fc-car group relative bg-white rounded-2xl overflow-hidden shadow-sm hover:shadow-xl transition-all duration-500 border border-gray-100 flex flex-col flex-none scroll-snap-align-start"
            >
              <div className="relative h-48 overflow-hidden bg-gray-50">
                <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent z-10 pointer-events-none" />
                <div className="absolute bottom-3 left-3 z-20">
                  <span className="bg-black/40 backdrop-blur-sm text-white text-[10px] font-medium px-2.5 py-1 rounded inline-flex items-center gap-1">
                    <MaterialIcon name="location_on" className="!text-[12px]" />
                    {v.location}
                  </span>
                </div>
                <Image
                  src={v.image}
                  alt={v.title}
                  fill
                  sizes="(max-width:767px) 85vw, 25vw"
                  className="object-contain group-hover:scale-110 transition-transform duration-700"
                />
              </div>
              <div className="p-4 flex-1 flex flex-col">
                {v.refundable ? (
                  <span className="text-green-600 text-[10px] font-bold uppercase tracking-wider mb-2">
                    Refundable
                  </span>
                ) : null}
                <h3 className="font-bold text-gray-900 text-sm line-clamp-1 group-hover:text-blue-600">
                  {v.title}
                </h3>
                <p className="text-[11px] text-gray-500 mb-3">
                  {v.serviceClass} · {v.passengers} seats · {v.baggage} bags
                </p>
                <div className="mt-auto pt-3 border-t border-gray-50 flex items-center justify-between">
                  <div>
                    <span className="text-[9px] text-gray-500 uppercase font-bold tracking-wider">
                      Transfer Price
                    </span>
                    <div className="text-sm font-bold text-gray-900">
                      {formatMoney(v.currency, v.price)}
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 bg-blue-50 text-blue-600 px-3 py-1.5 rounded-lg text-xs font-bold">
                    Book Now
                    <MaterialIcon name="arrow_forward" className="!text-[14px]" />
                  </span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
