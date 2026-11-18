import { useEffect } from "react";
import type { Me } from "../App";
import { SiteChrome } from "../components/SiteChrome";

export function PrivacyPage({ me }: { me: Me | null }) {
  useEffect(() => { document.title = "Privacy · Fitness Infinity"; }, []);
  return (
    <SiteChrome me={me}>
      <article className="site-section site-prose">
        <h1>Privacy</h1>
        <p>[GYM TO FILL IN: legal name] keeps this site. Write to [GYM TO FILL IN: contact email] to ask for access, a correction, or deletion.</p>
        <p>Account data is stored by Supabase. The sample database host in the project setup is in Europe. Confirm with counsel. [GYM TO FILL IN: the country where the live database is hosted.]</p>
        <h2>What the app stores</h2>
        <p>Creating an account stores your name, email, and password. You can later add a phone, address, fitness goal, and profile photo, book sessions, and keep a food log your trainer can see. Profile photos, payment proof photos, and refund account details are stored so the gym can show and check them.</p>
        <p>We record check-in date and time when you scan in at the gym.</p>
        <h2>Cookies and local storage</h2>
        <ul>
          <li>Supabase session, in local storage, so you can stay signed in.</li>
          <li>fi-color-scheme, in local storage, for the light or dark choice.</li>
          <li>fi-signup-code, in session storage, a flag while you enter the registration code. The code itself is not stored there.</li>
          <li>fi-attendance-feedback, in local storage, remembers the front-desk beep and vibration choice.</li>
        </ul>
        <p>The app does not set its own cookies and does not use analytics. The pages use a typeface stored with this site.</p>
      </article>
    </SiteChrome>
  );
}
