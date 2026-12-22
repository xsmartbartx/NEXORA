import { campaignFromSignupQuery, campaignMetadata } from "@nexora/auth/campaign-source";
import { SignUp } from "@nexora/auth/client";

export default async function SignUpPage(props: PageProps<"/sign-up/[[...sign-up]]">) {
  const campaign = campaignFromSignupQuery(await props.searchParams);
  return (
    <div className="flex flex-1 items-center justify-center px-6 py-20">
      <SignUp unsafeMetadata={campaignMetadata(campaign)} />
    </div>
  );
}
