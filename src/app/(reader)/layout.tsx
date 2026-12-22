/** The reader has no site header or tab bar; it brings its own controls. */
export default function ReaderLayout({ children }: LayoutProps<"/">) {
  return (
    <main id="main" className="min-h-dvh bg-background">
      {children}
    </main>
  );
}
