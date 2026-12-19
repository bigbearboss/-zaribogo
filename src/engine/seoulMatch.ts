import { seoulData } from './seoulData';
import type { DistrictMarket } from './consultingAnalysis';

// Mixed profiles such as chicken/pizza cannot be assigned to a single Seoul category.
const categories:Record<string,string>={
  cafe:'CS100010',cafe_indie_small:'CS100010',cafe_franchise_large:'CS100010',
  restaurant_korean:'CS100001',restaurant_chinese:'CS100002',restaurant_japanese_sushi:'CS100003',
  bakery_production:'CS100005',fast_food_qsr:'CS100006',restaurant_snack_gimbap:'CS100008',pub_bar:'CS100009',
  academy_cram:'CS200001',academy_language:'CS200002',academy_music:'CS200003',academy_art:'CS200003',
  clinic_primary:'CS200006',clinic_dental:'CS200007',pc_bang:'CS200019',gym_pt:'CS200024',
  auto_repair_tire:'CS200025',beauty:'CS200028',hair_salon:'CS200028',
  laundry_staffed:'CS200031',real_estate_brokerage:'CS200033',coin_karaoke:'CS200037',
  local_grocery_mart:'CS300001',convenience:'CS300002',convenience_store:'CS300002',
  mobile_phone_shop:'CS300004',butcher_shop:'CS300007',fruit_veg_shop:'CS300009',
  apparel_retail_casual:'CS300011',optician_shop:'CS300016',pharmacy:'CS300018',
  stationery_gift:'CS300021',beauty_cosmetics_retail:'CS300022',flower_shop:'CS300028'
};

export function districtMarket(census:unknown,industry:string):DistrictMarket|undefined{
  const region=(census as {regionMeta?:Record<string,string>}|null)?.regionMeta;
  if(!region || !/^11\d{6}$/.test(region.adm_cd) || !['서울','서울특별시'].includes(region.sido_nm)) return;
  const sector=categories[industry];
  if(typeof sector!=='string'||!region.sgg_nm||typeof region.emdong_nm!=='string') return;
  const dong=region.emdong_nm.trim().replace(/제(\d+)동$/,'$1동');
  const area=region.sgg_nm.trim()+' '+dong;
  const pair=seoulData.districts[area]?.[sector];
  if(!pair) return;
  return {area,sector:seoulData.sectors[sector],quarter:seoulData.quarter,now:pair.slice(0,3),prior:pair.slice(3,6),stores:pair[6],priorStores:pair[7]};
}
