"use client";

import { FormEvent, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { FindBookingModalSkeleton } from "@/components/ui/PageSkeletons";

type Phase = "form" | "loading" | "result" | "error";

type FindBookingModalProps = {
  open: boolean;
  onClose: () => void;
};

export function FindBookingModal({ open, onClose }: FindBookingModalProps) {
  const [phase, setPhase] = useState<Phase>("form");
  const [ref, setRef] = useState("");
  const [email, setEmail] = useState("");

  const reset = () => {
    setPhase("form");
    setRef("");
    setEmail("");
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const find = async (e: FormEvent) => {
    e.preventDefault();
    if (!ref.trim() || !email.trim()) return;
    setPhase("loading");
    await new Promise((r) => setTimeout(r, 1200));
    if (ref.toLowerCase().includes("err")) {
      setPhase("error");
    } else {
      setPhase("result");
    }
  };

  return (
    <Modal open={open} onClose={handleClose} labelledBy="fb-title" className="!max-w-md !rounded-2xl !shadow-2xl overflow-hidden">
      <div className="p-5 border-b border-gray-100 flex items-start justify-between gap-3">
        <div>
          <h2 id="fb-title" className="text-lg font-bold text-gray-900">
            Find your booking
          </h2>
          <p className="text-sm text-gray-500 mt-1">Enter your booking reference and email.</p>
        </div>
        <button type="button" className="hd-icon-btn" aria-label="Close" onClick={handleClose}>
          <MaterialIcon name="close" className="!text-[20px]" />
        </button>
      </div>

      <div className="modal-body p-5">
        {phase === "form" && (
          <form className="space-y-4" onSubmit={find} noValidate>
            <div className="field-box">
              <MaterialIcon name="confirmation_number" className="field-box-icon" />
              <div className="field-box-content">
                <label className="field-box-label" htmlFor="fb-ref">
                  Booking reference
                </label>
                <input
                  id="fb-ref"
                  className="field-box-input"
                  value={ref}
                  onChange={(e) => setRef(e.target.value)}
                  placeholder="e.g. NGK-123456"
                />
              </div>
            </div>
            <div className="field-box">
              <MaterialIcon name="mail" className="field-box-icon" />
              <div className="field-box-content">
                <label className="field-box-label" htmlFor="fb-email">
                  Email address
                </label>
                <input
                  id="fb-email"
                  type="email"
                  className="field-box-input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                />
              </div>
            </div>
            <button type="submit" className="btn w-full">
              Find booking
            </button>
          </form>
        )}

        {phase === "loading" && <FindBookingModalSkeleton />}

        {phase === "result" && (
          <div className="space-y-4">
            <div className="rounded-xl border border-primary/20 bg-[#f8fafc] p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Found</p>
              <p className="mt-1 font-bold text-gray-900">{ref || "NGK-DEMO"}</p>
              <p className="text-sm text-gray-500 mt-1">{email}</p>
              <p className="text-sm mt-3 text-[#344054]">
                Status: <b className="text-[var(--color-primary)]">Confirmed</b> (mock)
              </p>
            </div>
            <button type="button" className="btn w-full" onClick={handleClose}>
              Done
            </button>
          </div>
        )}

        {phase === "error" && (
          <div className="space-y-4 text-center py-4">
            <MaterialIcon name="error" className="!text-[40px] text-red-600" />
            <p className="text-sm text-gray-600">We couldn&apos;t find that booking. Please try again.</p>
            <button type="button" className="btn w-full inline-flex gap-2" onClick={() => setPhase("form")}>
              <MaterialIcon name="refresh" className="!text-[18px]" />
              <span>Try again</span>
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
}
