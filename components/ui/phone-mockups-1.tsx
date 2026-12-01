import React from "react";
import {
  ImageItem,
  PhoneCarousel,
} from "@/components/ui/phone-mockups-1-utils/phone-carousel";

const exampleImages: ImageItem[] = [
  {
    src: "/assets/aistudio/WhatsApp_Image_2026-07-28_at_2.52.33_PM_bdb6a7f6.jpeg",
    alt: "Urban Dash live service map view",
  },
  {
    src: "/assets/aistudio/WhatsApp_Image_2026-07-28_at_2.52.34_PM_cc504416.jpeg",
    alt: "Urban Dash instant match booking confirmation",
  },
  {
    src: "/assets/aistudio/WhatsApp_Image_2026-06-25_at_11.40.38_PM_6897ffdf.jpeg",
    alt: "Urban Dash live dispatch chat",
  },
];

interface PhoneMockupBasicProps {
  images?: ImageItem[];
  className?: string;
}

export default function PhoneMockupBasic({
  images = exampleImages,
  className,
}: PhoneMockupBasicProps) {
  return <PhoneCarousel images={images} className={className} />;
}
