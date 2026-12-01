import React, { useState } from "react";
import { MapPin } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ImageItem {
  src: string;
  alt: string;
}

interface PhoneCarouselProps {
  images: ImageItem[];
  className?: string;
}

export function PhoneCarousel({ images, className }: PhoneCarouselProps) {
  const [failedSrcs, setFailedSrcs] = useState<Record<string, boolean>>({});

  if (!images.length) return null;

  const leftItem = images[images.length > 1 ? 1 : 0];
  const centerItem = images[0];
  const rightItem = images[images.length > 2 ? 2 : 0];

  const renderPhoneFrame = (
    item: ImageItem,
    role: "left" | "center" | "right"
  ) => {
    const isCenter = role === "center";
    const hasFailed = failedSrcs[item.src];

    return (
      <div
        className={cn(
          "relative aspect-[9/17.2] select-none shrink-0 transform-gpu [backface-visibility:hidden]",
          "bg-gradient-to-b from-[#52525B] via-[#27272A] to-[#121216] ring-1 ring-white/25",
          isCenter
            ? "w-[144px] sm:w-[164px] rounded-[30px] p-[2.5px] z-20 -translate-y-2 shadow-[0_26px_55px_-10px_rgba(0,0,0,0.85),_0_0_32px_rgba(140,120,255,0.25)]"
            : "w-[112px] sm:w-[128px] rounded-[24px] p-[2px] z-10 translate-y-2 shadow-[0_18px_40px_-10px_rgba(0,0,0,0.65)]",
          role === "left" && "-rotate-[5deg] -mr-9 sm:-mr-10 origin-bottom-right",
          role === "right" && "rotate-[5deg] -ml-9 sm:-ml-10 origin-bottom-left"
        )}
      >
        {/* Physical Titanium Side Hardware Buttons */}
        <div
          className={cn(
            "absolute -left-[2.5px] bg-gradient-to-r from-[#111] to-[#3A3A3C] rounded-l-sm",
            isCenter ? "top-11 w-[2.5px] h-3" : "top-9 w-[2px] h-2.5"
          )}
        />
        <div
          className={cn(
            "absolute -left-[2.5px] bg-gradient-to-r from-[#111] to-[#3A3A3C] rounded-l-sm",
            isCenter ? "top-16 w-[2.5px] h-5" : "top-13 w-[2px] h-4"
          )}
        />
        <div
          className={cn(
            "absolute -left-[2.5px] bg-gradient-to-r from-[#111] to-[#3A3A3C] rounded-l-sm",
            isCenter ? "top-24 w-[2.5px] h-5" : "top-19 w-[2px] h-4"
          )}
        />
        <div
          className={cn(
            "absolute -right-[2.5px] bg-gradient-to-l from-[#111] to-[#3A3A3C] rounded-r-sm",
            isCenter ? "top-20 w-[2.5px] h-8" : "top-15 w-[2px] h-6"
          )}
        />

        {/* Subtle Antenna Bands */}
        <div className="absolute left-0 top-7 w-[2.5px] h-[1.5px] bg-white/20" />
        <div className="absolute right-0 top-7 w-[2.5px] h-[1.5px] bg-white/20" />
        <div className="absolute left-0 bottom-7 w-[2.5px] h-[1.5px] bg-white/20" />
        <div className="absolute right-0 bottom-7 w-[2.5px] h-[1.5px] bg-white/20" />

        {/* Inner Black OLED Bezel */}
        <div
          className={cn(
            "w-full h-full bg-[#09090B] shadow-[inset_0_0_6px_rgba(255,255,255,0.08)]",
            isCenter ? "rounded-[27.5px] p-[4px]" : "rounded-[22px] p-[3.5px]"
          )}
        >
          {/* Tempered Glass Display */}
          <div
            className={cn(
              "w-full h-full bg-white overflow-hidden relative flex flex-col",
              isCenter ? "rounded-[23.5px]" : "rounded-[18.5px]"
            )}
          >
            <div className="w-full h-full relative">
              {!hasFailed ? (
                <img
                  src={item.src}
                  alt={item.alt}
                  loading="eager"
                  decoding="sync"
                  referrerPolicy="no-referrer"
                  onError={() =>
                    setFailedSrcs((prev) => ({ ...prev, [item.src]: true }))
                  }
                  style={{ imageRendering: "-webkit-optimize-contrast" }}
                  className="w-full h-full object-cover object-top transform-gpu [backface-visibility:hidden] contrast-[1.04] saturate-[1.05]"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-[#EDE8FF] via-white to-[#DCE6F8] flex flex-col items-center justify-center p-2.5 text-[#1A1830]">
                  <div className="w-7 h-7 rounded-full bg-[#6450FF] text-white flex items-center justify-center shadow-md mb-1.5">
                    <MapPin size={12} />
                  </div>
                  <span className="text-[8px] font-bold text-center leading-tight">
                    {item.alt}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className={cn("w-full flex items-center justify-center", className)}>
      {/* Compact High-Clarity 3-Phone Fanned Stage */}
      <div className="flex items-center justify-center py-4 relative">
        {images.length > 1 && renderPhoneFrame(leftItem, "left")}
        {renderPhoneFrame(centerItem, "center")}
        {images.length > 2 && renderPhoneFrame(rightItem, "right")}
      </div>
    </div>
  );
}
