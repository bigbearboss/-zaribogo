import { supabase } from './supabase';

export type CreditProduct = {
  id: string;
  name: string;
  price: number;
  base_credits: number;
  bonus_credits: number;
  total_credits: number;
  is_b2b_only: boolean;
  badge_text: string | null;
  is_active: boolean;
  original_price?: number;
  promo_label?: string;
  promo_active?: boolean;
};

export async function fetchActiveCreditProducts(): Promise<CreditProduct[]> {
  const { data, error } = await supabase
    .from("credit_products")
    .select("*")
    .eq("is_active", true)
    .order("price", { ascending: true });

  if (error) {
    throw new Error(`상품 목록을 불러오지 못했습니다. (${error.message})`);
  }

  return (data ?? []) as CreditProduct[];
}
