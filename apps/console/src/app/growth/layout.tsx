import { GrowthNav } from "./growth-nav";

export default function GrowthLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <>
      <div className="mx-auto w-full max-w-6xl px-4 pt-6 sm:px-6 lg:px-8">
        <GrowthNav />
      </div>
      {children}
    </>
  );
}
