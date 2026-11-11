import React from 'react';
import { bookingConfig } from '../../config/booking.config';

interface BookingCTAProps {
  label?: string;
  variant?: 'primary' | 'outline' | 'subtle';
  className?: string;
  onClick?: (e: React.MouseEvent<HTMLAnchorElement>) => void;
}

export const BookingCTA: React.FC<BookingCTAProps> = ({
  label = "Đặt lịch trải nghiệm",
  variant = 'primary',
  className = "",
  onClick
}) => {
  const baseClasses = "inline-flex items-center justify-center font-medium transition-all duration-300 rounded-full cursor-pointer touch-manipulation select-none";
  
  const variants = {
    primary: "bg-[#C5A880] hover:bg-[#D4AF37] text-[#121212] px-7 py-3 text-sm font-semibold shadow-lg hover:shadow-[#C5A880]/20 hover:scale-[1.02]",
    outline: "border border-[#C5A880] text-[#E8DFD8] hover:bg-[#C5A880]/10 px-6 py-2.5 text-sm",
    subtle: "text-[#C5A880] hover:text-[#E8DFD8] text-sm underline underline-offset-4"
  };

  const handleClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    if (!bookingConfig.isConfigured) {
      e.preventDefault();
      alert("Hệ thống Đặt lịch trực tuyến đang được kết nối tên miền chính thức. Vui lòng quay lại sau ít phút hoặc liên hệ hotline salon!");
      console.warn("[BongBeautyLanding]", bookingConfig.warningMessage);
    }
  };

  return (
    <a
      href={bookingConfig.bookingUrl}
      onClick={handleClick}
      className={`${baseClasses} ${variants[variant]} ${className}`}
      target={bookingConfig.isConfigured ? "_blank" : undefined}
      rel={bookingConfig.isConfigured ? "noopener noreferrer" : undefined}
      aria-label={label}
    >
      <span>{label}</span>
      <span className="ml-2 font-serif text-base" aria-hidden="true">&rarr;</span>
    </a>
  );
};
