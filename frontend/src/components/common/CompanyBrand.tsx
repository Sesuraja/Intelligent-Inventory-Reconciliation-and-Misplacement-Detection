import { useState } from 'react';
import { Warehouse } from 'lucide-react';
import { useAppSettings } from '../../context/SettingsContext';

export function CompanyBrand() {
  const { settings } = useAppSettings();
  const [failedLogo, setFailedLogo] = useState('');
  const brand = settings.brandName?.trim() || '';
  const company = settings.companyName?.trim() || brand || 'WareSync';
  const logoUrl = settings.logoUrl?.trim() || '';
  const detail = [
    brand && brand.toLowerCase() !== company.toLowerCase() ? brand : '',
    settings.brandSubtitle?.trim(),
  ].filter(Boolean).join(' · ') || 'Intelligent Inventory';

  return (
    <span className="company-brand">
      <span className={`company-brand-mark ${logoUrl && failedLogo !== logoUrl ? 'has-image' : 'has-icon'}`} aria-hidden="true">
        {logoUrl && failedLogo !== logoUrl
          ? <img src={logoUrl} alt="" onError={() => setFailedLogo(logoUrl)} />
          : <Warehouse size={21} strokeWidth={1.85} />}
      </span>
      <span className="company-brand-type">
        <strong title={company}>{company}</strong>
        <small title={detail}>{detail}</small>
      </span>
    </span>
  );
}
