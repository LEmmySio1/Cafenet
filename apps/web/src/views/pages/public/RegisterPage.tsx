import OnboardingSteps from '../../components/OnboardingSteps'

export default function RegisterPage() {
  return <section className="text-page"><p className="eyebrow">For coffee shop owners</p><h1>Bring your shop on board.</h1><p className="intro">Registration is not open yet.</p><h2>How onboarding will work</h2><OnboardingSteps /><aside className="notice"><h2>Account services are in development</h2><p>This page does not collect personal details or create accounts.</p></aside><p>Before registering, read the <a className="text-link" href="#/terms">Terms of Use</a> and <a className="text-link" href="#/privacy">Privacy Policy</a>.</p><div className="page-actions"><a className="button button-secondary" href="#/sign-in">Already have an account? Sign in</a><a className="text-link" href="#/">Return home</a></div></section>
}
