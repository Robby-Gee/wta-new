// White band at the top of a page: a headline on the left, supporting detail on the right.
export function PageHeader({ title, children }: { title: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="band">
      <div className="wrap flex flex-col gap-6 py-10 md:flex-row md:items-end md:justify-between md:py-14">
        <h1 className="text-3xl leading-tight sm:text-[2.6rem] max-w-2xl">{title}</h1>
        {children && <div className="text-muted md:max-w-xl">{children}</div>}
      </div>
    </div>
  )
}
