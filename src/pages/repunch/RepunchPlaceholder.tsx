import { Card, PageTitle, Badge } from '../../components/ui'
import { REPUNCH_TEXT, type RepunchPageText } from '../../constants/d2cRepunch'

/** D2C Repunching page until its step is built (2026-12-17, step 1): what it will do, in the app's own look. */
export default function RepunchPlaceholder({ page, note }: { page: RepunchPageText; note?: string }) {
  return (
    <div className="space-y-5">
      <PageTitle title={page.title} sub={page.sub} right={<Badge tone="info">{REPUNCH_TEXT.STEP(page.step)}</Badge>} />
      <Card className="p-5">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-ink-900">{REPUNCH_TEXT.WILL_DO}</h2>
          <Badge tone="neutral">{REPUNCH_TEXT.BUILDING}</Badge>
        </div>
        <ul className="mt-3 space-y-2 text-sm text-ink-700">
          {page.will.map((w) => (
            <li key={w} className="flex gap-2"><span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />{w}</li>
          ))}
        </ul>
      </Card>
      <p className="text-xs text-ink-500">{note ?? REPUNCH_TEXT.NO_REPUNCH_YET}</p>
    </div>
  )
}
