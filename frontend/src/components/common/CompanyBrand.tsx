import { useState } from 'react';
import { useAppSettings } from '../../context/SettingsContext';

function OrangeWarehouseMark() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 2.5L20.5 7.4V16.6L12 21.5L3.5 16.6V7.4L12 2.5Z"
        stroke="var(--action)"
        strokeWidth="2"
        strokeLinejoin="round"
        fill="var(--brand-tint)"
      />
      <path
        d="M12 2.5V12M12 12L20.5 7.4M12 12L3.5 7.4"
        stroke="var(--action)"
        strokeWidth="1.9"
        strokeLinejoin="round"
      />
      <path
        d="M8.2 14.2L12 16.4L15.8 14.2"
        stroke="var(--action)"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function CompanyBrand() {
  const { settings } = useAppSettings();
  const [failedLogo, setFailedLogo] = useState('');
  const brand = settings.brandName?.trim() || '';
  const company = settings.companyName?.trim() || '';
  const title = brand || company;
  const logoUrl = settings.logoUrl?.trim() || '';
  const detail = [
    brand && company && brand.toLowerCase() !== company.toLowerCase() ? company : '',
    settings.brandSubtitle?.trim(),
  ].filter(Boolean).join(' · ');

  const showCustomImage = Boolean(logoUrl && failedLogo !== logoUrl);

  return (
    <span className="company-brand">
      <span className={`company-brand-mark ${showCustomImage ? 'has-image' : 'has-icon'}`} aria-hidden="true">
        {showCustomImage
          ? <img src={logoUrl} alt="" onError={() => setFailedLogo(logoUrl)} />
          : <OrangeWarehouseMark />}
      </span>
      {(title || detail) && (
        <span className="company-brand-type">
          {title && <strong title={title}>{title}</strong>}
          {detail && <small title={detail}>{detail}</small>}
        </span>
      )}
    </span>
  );
}
