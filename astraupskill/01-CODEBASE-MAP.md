# 1. Codebase map

Read this map by following data names. `featureConfigId` must remain paired with `versionId` at every repository call. `activeVersionId` is the pointer consumed by evaluation and cache reads. `auditTrail` is presentation data with a permission-dependent projection. When a service method gains an actor argument, search every route, page, hook, and test caller before declaring the change complete. The separate list, detail, evaluate, versions, publish, and rollback endpoints mean a guard fixed in one file does not secure its siblings. The map is a checklist for those call sites.

The request lifecycle begins in route modules under [src/app/api](../src/app/api). They parse JSON, obtain an actor, call a service, and map failures to the stable envelope in [api-response.ts](../src/lib/http/api-response.ts). Route guards are useful at the HTTP edge, but they are not the only trust boundary: [feature-config-service.ts](../src/services/feature-config-service.ts) calls `assertPermission` before create, publish, rollback, and evaluation operations. This matters for server actions, jobs, and tests that call a service without a route.

The service coordinates three repositories. [feature-config-repository.ts](../src/repositories/feature-config-repository.ts) stores configs and versions in the process-local state, [audit-repository.ts](../src/repositories/audit-repository.ts) records history, and [user-repository.ts](../src/repositories/user-repository.ts) resolves actors. The shared state and its transaction seam live in [mock-db.ts](../src/lib/data/mock-db.ts). `getMockDb()` returns the current state; `resetMockDb()` restores independent seed data; `withMockTransaction` clones state, runs a synchronous callback, and swaps the clone into place only when the callback returns.

Rules are shaped by [feature-config-schemas.ts](../src/lib/validation/feature-config-schemas.ts). Conditions support text operators and numeric `gte`/`lte` only for `user.usageCount`, with finite numeric values. Rule and condition IDs are unique. [evaluator.ts](../src/lib/runtime/evaluator.ts) reads fields, applies operators, orders rules by priority, and computes a stable rollout bucket from subject key, feature key, and version ID. [config-cache.ts](../src/lib/cache/config-cache.ts) caches the active version for thirty seconds; mutation invalidates only after a successful transaction.

The UI starts in [layout.tsx](../src/app/layout.tsx), where dynamic actor and child content are wrapped in React `Suspense`. Detail hooks and components call the API and render audit and timeline views. The startup fix belongs at this boundary, and it is worth naming precisely rather than waving at "dynamic reads" - see the section below.

Practice: trace a publish from `POST .../publish` to the audit write. Solution: route guard and body parsing occur first; the route calls `publishVersion`; the service checks `versions:publish`, enters `withMockTransaction`, marks the old active version retired, marks the draft active, updates `activeVersionId`, and records audit; only after return does it invalidate cache.

## About the `Suspense` wrappers in `layout.tsx`

`src/app/layout.tsx` wraps both `<ActorSwitcher>` and `{children}` in
`<Suspense fallback={null}>`:

```tsx
<Suspense fallback={null}><ActorSwitcher actors={actors} /></Suspense>
...
<main className="flex-1"><Suspense fallback={null}>{children}</Suspense></main>
```

What this guards against: a client component below this point calls a dynamic
API - in this app, `useSearchParams()` in the actor switcher. In the App
Router, a component reading `useSearchParams()` must sit inside a `Suspense`
boundary, or the build reports it as a client-side-rendering bailout:

```text
useSearchParams() should be wrapped in a suspense boundary at page "/".
Read more: https://nextjs.org/docs/messages/missing-suspense-with-csr-bailout
```

Two honest caveats a learner should carry away:

1. `fallback={null}` around **all** `{children}` means the entire page area
   renders as nothing while streaming, instead of a skeleton. For the actor
   switcher (a small control) `null` is defensible; for the whole page it is
   not. A real fix gives `{children}` a layout-shaped skeleton, or - better -
   moves the boundary down to the component that actually needs it instead of
   wrapping the page.
2. This was **never checked in a browser**; the delivery limits say so. The
   evidence is a compiling production build, which tells you the bailout error
   is gone and nothing about what the user sees during streaming.

Treat this one as "applied, understood, not finished", and make narrowing the
boundary your first exercise if you want to practice App Router streaming.
