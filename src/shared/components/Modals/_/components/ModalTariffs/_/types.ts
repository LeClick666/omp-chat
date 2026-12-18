import { FunctionComponent } from 'preact';

// API Types
export type PeriodType = '1day' | 'month' | 'quarter' | 'halfyear' | 'year';
export type TabType = 'monthly' | 'quarterly' | 'halfyearly' | 'yearly';

export interface ApiPricing {
    id: string;
    period: PeriodType;
    price: string;
    base_price: string | null;
    discount: string;
    sort_order: number;
    credits: string;
    is_active: boolean;
    trial_enabled?: boolean;
    trial_price?: string | null;
    trial_days?: number | null;
}

export interface ApiPlan {
    id: string;
    name: string;
    sort_order: number;
    is_active: boolean;
    pricing: ApiPricing[];
}

// UI Types
export interface TariffFeature {
    icon: FunctionComponent<{ color?: string }>;
    text: string;
    enabled: boolean;
}

export interface PeriodPricing {
    id: string | undefined;
    price: string;
    oldPrice: string | null;
    discount: string | null;
    period: string;
    trialEnabled?: boolean;
    trialPrice?: string | null;
    trialDays?: number | null;
    fullPrice?: string;
}

export interface Tariff {
    id: string;
    title: string;
    titleIcon?: FunctionComponent<{ color?: string }>;
    description: string;
    requests: string;
    features: TariffFeature[];
    buttonText: string;
    className: string;
    iconColor?: string;
    popular: boolean;
    is_disabled: boolean;
    pricing: {
        monthly: PeriodPricing;
        quarterly: PeriodPricing;
        halfyearly: PeriodPricing;
        yearly: PeriodPricing;
    };
}

