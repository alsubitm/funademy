import { programName, runTitle, runWhen, type RunLabelSource } from '@/lib/run-label';

type Lang = 'ar' | 'en';

/** English e² programme name, isolated so it reads correctly inside RTL text. */
export function ProgramName({ program }: { program: { nameEn: string } | null | undefined }) {
  return <bdi>{programName(program)}</bdi>;
}

/** JSX twin of `runLabel()`: «Bricks Challenge · الأحد 17:00». */
export function RunName({ run, lang, withTitle = false, digits = 'latn' }: {
  run: RunLabelSource; lang: Lang; withTitle?: boolean; digits?: 'latn' | 'arab';
}) {
  const when = runWhen(run, lang, digits);
  const title = withTitle ? runTitle(run, lang) : '';
  return (
    <>
      <ProgramName program={run.program} />
      {when && <> · {when}</>}
      {title && <> · {title}</>}
    </>
  );
}
