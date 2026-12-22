import { campaignFromSignupQuery, campaignMetadata } from "@nexora/auth/campaign-source";
import { SignIn } from "@nexora/auth/client";

export default async function SignInPage(props: PageProps<"/sign-in/[[...sign-in]]">) {
  const campaign = campaignFromSignupQuery(await props.searchParams);
  return (
    <div className="flex flex-1 items-center justify-center px-6 py-20">
      {/* Used only when this creates an account, e.g. a first sign-in with Google. */}
      <SignIn unsafeMetadata={campaignMetadata(campaign)} />
    </div>
  );
}
