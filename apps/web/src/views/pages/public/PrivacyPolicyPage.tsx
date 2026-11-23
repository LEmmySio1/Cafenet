export default function PrivacyPolicyPage() {
  return <article className="text-page policy">
    <p className="eyebrow">Coffee Management</p>
    <h1>Privacy Policy</h1>
    <p className="policy-date">Effective 23 November 2026</p>
    <p className="intro">This notice explains how the Coffee Management portal handles personal information. The public pages collect none. Sign-in is available for accounts set up by the platform team; registration and other account features are still in development, and the sections below describe how they work or will work.</p>

    <h2>Information we use</h2>
    <ul>
      <li><strong>Account details:</strong> your name, email address and password. Passwords are never stored as entered, only as a salted hash.</li>
      <li><strong>Shop applications:</strong> the shop's name, description, contact email, phone number and address.</li>
      <li><strong>Work records your shop creates:</strong> orders, recorded payments and refunds, stock changes, attendance times, schedules, restock requests and a history of who changed what. Walk-in sales do not record customer identities.</li>
    </ul>

    <h2>Why we use it</h2>
    <p>To create and secure accounts, review shop applications, let each shop run its inventory, orders and staff, keep stock and sales history accurate, and protect the portal from misuse.</p>

    <h2>Who can access it</h2>
    <p>Access depends on your role in each shop. Employees see their own attendance, schedule and profile. Owners and managers see their own shop's records. One shop can never see another shop's records. Platform administrators review shop applications and may access a shop's records only for support, and that access is recorded. Public shop pages show only information the shop publishes, never recipes, costs, stock levels or staff records.</p>

    <h2>Your choices and rights</h2>
    <p>Under the Data Privacy Act of 2012 (Republic Act No. 10173), you may ask to be informed, access your information, correct it, object to processing, or request blocking, erasure or a copy in a portable format. You may also complain to the National Privacy Commission. Some records must be kept for accounting, tax or labor obligations even after a request. We may need to confirm your identity before acting on a request.</p>

    <h2>Security</h2>
    <p>Passwords are hashed with scrypt. Sign-in uses random session tokens that are stored only as hashes. Every private request rechecks your account, role and shop access. Change history never records passwords or session tokens. The portal must be served over HTTPS in production.</p>

    <h2>Retention limits</h2>
    <ul>
      <li><strong>Public page visits:</strong> no personal information is stored.</li>
      <li><strong>Storage notice setting:</strong> kept in your browser until you clear this site's data.</li>
      <li><strong>Sign-in sessions:</strong> end at sign-out or 8 hours after sign-in, whichever comes first. An ended session cannot be used again.</li>
      <li><strong>Staff invitations:</strong> expire and can be used only once.</li>
      <li><strong>Accounts:</strong> closing an account disables sign-in everywhere. Your name stays attached to records you created only for as long as the shop must keep those records.</li>
      <li><strong>Shop records:</strong> kept while the shop account is active, then only for the period Philippine accounting, tax and labor rules require, after which they are deleted or anonymized.</li>
    </ul>

    <h2>Cookies and browser storage</h2>
    <p>The portal uses no cookies, analytics or advertising trackers. It saves one setting in your browser's local storage to remember that you closed the storage notice. Your sign-in session token is kept in page memory only, so it is cleared when you sign out, reload or close the tab.</p>

    <h2>Outside services</h2>
    <p>The portal loads no third-party scripts, fonts or trackers. If hosting or email providers are added to run account services, this notice will name what they receive before those services open.</p>

    <h2>Changes to this notice</h2>
    <p>We will update the effective date above whenever this notice changes.</p>

    <footer className="policy-footer">This notice applies to the Coffee Management portal. For questions or requests about your information, use <a className="text-link" href="#/contact">Contact Us</a>. Read the <a className="text-link" href="#/terms">Terms of Use</a>.</footer>
  </article>
}
