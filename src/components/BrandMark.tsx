import React from 'react';

interface BrandMarkProps {
  size?: number;
  showWordmark?: boolean;
}

export const BrandMark: React.FC<BrandMarkProps> = ({size = 28, showWordmark = true}) => {
  return (
    <span className="inline-flex items-center gap-2.5 shrink-0 select-none">
      <svg
        width={size}
        height={size}
        viewBox="0 0 512 512"
        fill="none"
        aria-hidden="true"
        className="shrink-0 rounded-[22%]"
      >
        <rect
          width="512"
          height="512"
          rx="112"
          className="fill-[#111113] dark:fill-[#F4F4F5]"
        />
        <path
          d="M116 372V140H168L256 266L344 140H396V372H344V226L266 336H246L168 226V372H116Z"
          className="fill-[#FAF9F6] dark:fill-[#0B0B0C]"
        />
        <path
          d="M236 164L284 192L236 220V164Z"
          className="fill-[#111113] dark:fill-[#F4F4F5]"
        />
        <path
          d="M240 172L276 192L240 212V172Z"
          className="fill-[#FAF9F6] dark:fill-[#0B0B0C]"
        />
      </svg>
      {showWordmark && (
        <span className="font-display text-base font-bold tracking-tight whitespace-nowrap text-[#111113] dark:text-[#F4F4F5]">
          Muse Tuber
        </span>
      )}
    </span>
  );
};
