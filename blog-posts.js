/* =====================================================================
   GLIME BLOG - लेखों की सूची (सिर्फ़ यही फ़ाइल बदलनी है)

   नया लेख जोड़ने के 3 आसान कदम:
   1. blog/_template.html की कॉपी बनाइए, नाम रखिए जैसे  blog/my-first-post.html
      और उसमें अपना लेख लिखिए (फ़ाइल के ऊपर के TODO बदलना न भूलें)।
   2. नीचे की सूची में, सबसे ऊपर, एक पंक्ति जोड़िए (उदाहरण नीचे दिया है)।
   3. sitemap.xml में उस लेख का पता जोड़ दीजिए (Google के लिए, ज़रूरी नहीं पर अच्छा है)।

   बस। blog.html पर कार्ड अपने-आप आ जाएगा। सबसे नई तारीख़ वाला लेख सबसे ऊपर दिखता है।

   हर लेख के खाने:
     title    : लेख का शीर्षक
     url      : फ़ाइल का रास्ता, जैसे "blog/my-first-post.html"
     date     : "YYYY-MM-DD" रूप में, जैसे "2026-12-01"
     tag      : छोटा विषय, जैसे "Guide", "Product", "Export", "Founder"
     summary  : 1 से 2 पंक्ति का सार (कार्ड पर और Google में दिखता है)
     image    : (वैकल्पिक) कवर तस्वीर, जैसे "glime-library/blog-my-post.webp"
     minutes  : (वैकल्पिक) पढ़ने में लगने वाले मिनट, जैसे 4

   उदाहरण (शुरू करने के लिए इसके आगे से // हटाइए और बदलिए):
   {
     title: "Why every enquiry matters",
     url: "blog/why-every-enquiry-matters.html",
     date: "2026-12-01",
     tag: "Guide",
     summary: "A short note on what a late reply really costs a small business.",
     image: "",
     minutes: 4
   },
   ===================================================================== */

window.GLIME_POSTS = [
  {
    title: "WhatsApp API Pricing in India (2026): Rates and Calculator",
    url: "blog/whatsapp-api-pricing-in-india.html",
    date: "2026-12-23",
    tag: "Guide",
    summary: "Meta's per-message rates for India, what changed on 1 October 2026, and a calculator for your monthly bill.",
    image: "",
    minutes: 4
  },
  {
    title: "Selling to Dubai without speaking Arabic: how the GLIME Export Agent works",
    url: "blog/export-agent-sell-across-borders.html",
    date: "2026-11-30",
    tag: "Export",
    summary: "A small Indian business can talk to overseas distributors in their own language while reading everything in its own. How the Export Agent works, and where it always stops.",
    image: "glime-library/blog-export-agent-cover.svg",
    minutes: 5
  }
];
