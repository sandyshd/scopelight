import { Progress, Tooltip } from "@mantine/core";
import { barSections, type Progress as P } from "../assessments";

/** How far an assessment has got: one coloured section per answer, grey for the rest. */
export default function AssessmentBar({ progress, size = 8 }: { progress: P; size?: number }) {
  return (
    <Progress.Root size={size} radius="xl" aria-label={`${progress.answered} of ${progress.total} requirements answered`}>
      {barSections(progress).map((s) => (
        <Tooltip key={s.status} label={`${s.status}: ${s.count}`} withArrow>
          <Progress.Section value={s.value} color={`${s.color}.${s.color === "gray" ? 5 : 7}`} />
        </Tooltip>
      ))}
    </Progress.Root>
  );
}
