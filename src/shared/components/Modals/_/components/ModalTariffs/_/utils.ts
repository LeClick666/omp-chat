import { IconCamera } from '@/shared/icons/chat/IconCamera';
import { IconBrain } from '@/shared/icons/IconBrain';
import { IconImage } from '@/shared/icons/IconImage';
import { IconFlash } from '@/shared/icons/IconFlash';
import type { ApiPlan, ApiPricing, PeriodType, Tariff, TabType, PeriodPricing } from './types';

// Constants
const PERIOD_LABELS: Record<PeriodType, string> = {
    '1day': 'на 1 день',
    'month': 'в месяц',
    'quarter': 'в 3 месяца',
    'halfyear': 'в 6 месяцев',
    'year': 'в год',
};

// Helper to get pricing for active tab
export const getPricingForTab = (tariff: Tariff, activeTab: TabType): PeriodPricing => {
    return tariff.pricing[activeTab];
};

// Format helpers
const formatPrice = (price: string): string => {
    const num = parseFloat(price);
    return num === 0 ? 'Бесплатно' : `${Math.round(num).toLocaleString('ru-RU')} ₽`;
};

const formatCredits = (credits: string): string => {
    const num = parseFloat(credits);
    return `${num.toLocaleString('ru-RU')} поинтов`;
};

const formatDiscount = (pricing: ApiPricing | undefined): string | null => {
    if (!pricing?.discount || parseFloat(pricing.discount) === 0) return null;
    return `-${Math.round(parseFloat(pricing.discount))}%`;
};

// Plan configuration helpers
interface PlanConfig {
    description: string;
    buttonText: string;
    hasVideoGeneration: boolean;
    className?: string;
    iconColor?: string;
    popular?: boolean;
    titleIcon?: typeof IconFlash;
}

const PLAN_CONFIG: Record<string, PlanConfig> = {
    'Старт': {
        description: 'Полный доступ ко всем функциям (кроме генерации видео) на 1 день',
        buttonText: 'Попробовать',
        hasVideoGeneration: false,
    },
    'Плюс': {
        description: 'Пользуйтесь флагманскими моделями, генерируйте изображения',
        buttonText: 'Перейти на Плюс',
        hasVideoGeneration: true,
        className: 'pro',
        iconColor: '#fff',
        popular: true,
    },
    'Про': {
        description: 'Максимальная выгода по демократичной цене',
        buttonText: 'Перейти на Про',
        hasVideoGeneration: true,
        titleIcon: IconFlash,
    },
};

const getFeatures = (planName: string) => {
    const config = PLAN_CONFIG[planName as keyof typeof PLAN_CONFIG];
    const hasVideo = config?.hasVideoGeneration ?? true;

    return [
        { icon: IconBrain, text: 'ИИ-модели с рассуждением', enabled: true },
        { icon: IconImage, text: 'Генерация изображений', enabled: true },
        { icon: IconCamera, text: 'Генерация видео', enabled: hasVideo },
    ];
};

// Transform API pricing to period pricing
const createPeriodPricing = (
    apiPricing: ApiPricing | undefined,
    fallbackPricing: ApiPricing | undefined,
    defaultPeriodLabel: string
): PeriodPricing => {
    const pricing = apiPricing || fallbackPricing;

    // Определяем, есть ли триал
    const trialEnabled = pricing?.trial_enabled || false;
    const trialPrice = pricing?.trial_price;
    const trialDays = pricing?.trial_days;

    // Если триал включен и есть триальная цена - показываем её как основную
    const displayPrice = (trialEnabled && trialPrice !== null && trialPrice !== undefined)
        ? formatPrice(trialPrice)
        : formatPrice(pricing?.price || '0');

    return {
        id: pricing?.id,
        price: displayPrice,
        oldPrice: pricing?.base_price ? formatPrice(pricing.base_price) : null,
        discount: formatDiscount(pricing),
        period: pricing?.period ? PERIOD_LABELS[pricing.period] : defaultPeriodLabel,
        trialEnabled,
        trialPrice: trialPrice !== null && trialPrice !== undefined ? formatPrice(trialPrice) : null,
        trialDays: trialDays || null,
        fullPrice: formatPrice(pricing?.price || '0'),
    };
};

// Check if plan is disabled
const isPlanDisabled = (apiPlan: ApiPlan): boolean => {
    if (!apiPlan.is_active) return true;
    if (!apiPlan.pricing || apiPlan.pricing.length === 0) return false;
    return !apiPlan.pricing.some(p => p.is_active);
};

// Transform API response to component format
export const transformApiPlans = (apiPlans: ApiPlan[]): Tariff[] => {
    return apiPlans
        // Фильтруем выключенные планы - не показываем их вообще
        .filter(plan => !isPlanDisabled(plan))
        .sort((a, b) => a.sort_order - b.sort_order)
        .map(plan => {
            // Create pricing map for easy access
            const pricingMap = new Map<PeriodType, ApiPricing>();
            plan.pricing.forEach(p => {
                pricingMap.set(p.period, p);
            });

            // Get pricing for different periods
            const basePricing = pricingMap.get('month') || pricingMap.get('1day');
            const quarterPricing = pricingMap.get('quarter');
            const halfyearPricing = pricingMap.get('halfyear');
            const yearPricing = pricingMap.get('year');

            // Plans with fixed period (like "Старт" with 1day) use base pricing for all periods
            const isFixedPeriod = plan.name === 'Старт';

            // Get plan configuration
            const config = PLAN_CONFIG[plan.name as keyof typeof PLAN_CONFIG] || {
                description: '',
                buttonText: 'Выбрать план',
                hasVideoGeneration: true,
            };

            return {
                id: plan.id,
                title: plan.name,
                titleIcon: config.titleIcon,
                description: config.description,
                requests: formatCredits(basePricing?.credits || '0'),
                features: getFeatures(plan.name),
                buttonText: config.buttonText,
                className: config.className || '',
                iconColor: config.iconColor,
                popular: config.popular || false,
                is_disabled: isPlanDisabled(plan),
                pricing: {
                    monthly: createPeriodPricing(
                        basePricing,
                        undefined,
                        isFixedPeriod ? (basePricing?.period ? PERIOD_LABELS[basePricing.period] : 'в месяц') : 'в месяц'
                    ),
                    quarterly: createPeriodPricing(
                        isFixedPeriod ? basePricing : quarterPricing,
                        basePricing,
                        '/3 мес'
                    ),
                    halfyearly: createPeriodPricing(
                        isFixedPeriod ? basePricing : halfyearPricing,
                        basePricing,
                        '/6 мес'
                    ),
                    yearly: createPeriodPricing(
                        isFixedPeriod ? basePricing : yearPricing,
                        basePricing,
                        '/год'
                    ),
                },
            };
        });
};
