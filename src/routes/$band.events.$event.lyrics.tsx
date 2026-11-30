import { Link, createFileRoute, getRouteApi } from '@tanstack/react-router'
import { ShowMode } from '#/components/SetlistViews'
import { bandOp } from '#/server/fns'

export const Route = createFileRoute('/$band/events/$event/lyrics')({
  loader: ({ params }) => bandOp('getSetlist', params.band, { event: params.event }),
  component: Show,
})

const bandRoute = getRouteApi('/$band')

function Show() {
  const { event, sets, sheets } = Route.useLoaderData()
  const band = bandRoute.useLoaderData()
  return <ShowMode title={event.title} sets={sets} sheets={sheets} lyrics back={(p) => <Link to="/$band/events/$event/setlist" params={{ band: band.slug, event: event.slug }} {...p} />} />
}
