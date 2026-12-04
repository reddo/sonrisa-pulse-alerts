import type { SourceAdapterType } from '@sonrisa/shared';
import { gdacsAdapter, nasaEonetAdapter } from './eonet-gdacs.adapter.ts';
import { cryptoFxAdapter, secEdgarAdapter } from './market.adapter.ts';
import { gdeltAdapter, newsdataAdapter, rssAtomAdapter } from './news.adapter.ts';
import { noaaNwsAdapter } from './noaa-nws.adapter.ts';
import type { SourceFeedAdapter } from './types.ts';
import { usgsEarthquakeAdapter } from './usgs-earthquake.adapter.ts';

const ADAPTERS: Partial<Record<SourceAdapterType, SourceFeedAdapter>> = {
  usgs_geojson: usgsEarthquakeAdapter,
  noaa_nws: noaaNwsAdapter,
  nasa_eonet: nasaEonetAdapter,
  gdacs: gdacsAdapter,
  sec_edgar: secEdgarAdapter,
  crypto_fx: cryptoFxAdapter,
  rss_atom: rssAtomAdapter,
  gdelt: gdeltAdapter,
  newsdata: newsdataAdapter,
};

export function getSourceFeedAdapter(
  adapterType: SourceAdapterType,
): SourceFeedAdapter | undefined {
  return ADAPTERS[adapterType];
}
