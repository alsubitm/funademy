import localFont from 'next/font/local';

// Web fonts are subset WOFF2 builds of the OFL TTFs in src/fonts
// (scripts/build-web-fonts.sh; sources and licenses in src/fonts/sources.json).
// Publishing must never require Google CSS/font downloads.
export const baloo = localFont({
  preload: false,
  src: '../fonts/BalooBhaijaan2-Variable.woff2',
  weight: '400 800', display: 'swap', variable: '--font-baloo',
});
export const plexArabic = localFont({
  preload: false,
  src: [
    { path: '../fonts/IBMPlexSansArabic-Light.woff2', weight: '300' },
    { path: '../fonts/IBMPlexSansArabic-Regular.woff2', weight: '400' },
    { path: '../fonts/IBMPlexSansArabic-Medium.woff2', weight: '500' },
    { path: '../fonts/IBMPlexSansArabic-SemiBold.woff2', weight: '600' },
    { path: '../fonts/IBMPlexSansArabic-Bold.woff2', weight: '700' },
  ],
  display: 'swap', variable: '--font-plex-arabic',
});
export const plexMono = localFont({
  preload: false,
  src: [
    { path: '../fonts/IBMPlexMono-Regular.woff2', weight: '400' },
    { path: '../fonts/IBMPlexMono-Medium.woff2', weight: '500' },
    { path: '../fonts/IBMPlexMono-SemiBold.woff2', weight: '600' },
    { path: '../fonts/IBMPlexMono-Bold.woff2', weight: '700' },
  ],
  display: 'swap', variable: '--font-plex-mono',
});
export const spaceGrotesk = localFont({
  preload: false,
  src: '../fonts/SpaceGrotesk-Variable.woff2',
  weight: '500 700', display: 'swap', variable: '--font-v3-display',
});
export const manrope = localFont({
  preload: false,
  src: '../fonts/Manrope-Variable.woff2',
  weight: '400 800', display: 'swap', variable: '--font-v3-body',
});
export const notoArabic = localFont({
  src: '../fonts/NotoSansArabic-Variable.woff2',
  weight: '400 900', display: 'swap', variable: '--font-v3-arabic',
});
