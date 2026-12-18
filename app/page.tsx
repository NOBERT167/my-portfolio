import { Navbar } from "@/components/navbar";
import { Hero } from "@/components/hero";
import { About } from "@/components/about";
import { Projects } from "@/components/projects";
import { Testimonials } from "@/components/testimonials";
import { Skills } from "@/components/skills";
import { Experience } from "@/components/experience";
import { Contact, Footer } from "@/components/contact";
import { ScrollWorldLoader } from "@/components/world/scroll-world-loader";

export default function Home() {
  return (
    <>
      <ScrollWorldLoader />
      <div className="relative z-10 overflow-x-clip">
        <Navbar />
        <main id="main-content">
          <Hero />
          <About />
          <Projects />
          <Testimonials />
          <Experience />
          <Skills />
          <Contact />
        </main>
        <Footer />
      </div>
    </>
  );
}
