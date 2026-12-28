import { logoutAction } from "@/app/(site)/actions";
import { ChangePasswordForm } from "@/components/change-password-form";
import { PageIn } from "@/components/page-motion";
import { Button } from "@/components/ui/button";
import { routes } from "@/lib/routes";
import { messages } from "@/messages/en";
import { requireUser } from "@/server/auth/require";
import { changePasswordAction } from "./actions";

export default async function AccountPage() {
  const user = await requireUser(routes.account);
  const text = messages.account;

  return (
    <PageIn>
      <div className="mx-auto flex max-w-md flex-col gap-8 px-4 pt-8 md:px-8">
        <div className="flex flex-col gap-2">
          <h1 className="font-heading text-4xl font-bold">{text.title}</h1>
          <p className="mt-2 font-medium break-words">{user.name}</p>
          <p className="text-sm break-all text-muted-foreground">
            {user.email}
          </p>
        </div>
        {user.shared ? (
          <p className="text-sm text-muted-foreground">{text.shared}</p>
        ) : (
          <ChangePasswordForm
            email={user.email}
            changeAction={changePasswordAction}
          />
        )}
        <form action={logoutAction} className="border-t border-border pt-6">
          <Button
            type="submit"
            variant="outline"
            size="lg"
            className="h-11 px-4 text-base"
          >
            {messages.auth.logout}
          </Button>
        </form>
      </div>
    </PageIn>
  );
}
