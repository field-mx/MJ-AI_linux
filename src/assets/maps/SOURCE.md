# World land outline

Natural Earth, 1:110 million physical land, public domain.

- Data: https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_110m_land.geojson
- Dataset: https://www.naturalearthdata.com/downloads/110m-physical-vectors/110m-land/
- Terms: https://www.naturalearthdata.com/about/terms-of-use/
- Retrieved: 2026-11-12; GeoJSON 138,160 bytes; 119 land polygons after omitting Antarctica.

`world-land.svg` is derived from these real polygon coordinates, rounded to two decimal places, using x=(longitude+180)/360*1000, y=(85-latitude)/145*460. The viewport clips polar regions. No country/administrative borders, city labels or external tiles are included. Company coordinates use precisely the same projection. Natural Earth data is public domain; the source remains documented here and credited beside the map.
