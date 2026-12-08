import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import AccountAccess from "./AccountAccess";
import { I18nProvider } from "./i18n";
import "./design-tokens.css";
import "./styles.css";
import "./bootstrap.css";
import "./shell.css";
import "./person-overview.css";
import "./family-meals.css";
import "./family-person-setup.css";
import "./family-settings.css";
import "./ingredient-catalogue.css";
import "./delivery-menu.css";
import "./core-planning.css";
import "./pantry-shopping.css";
import "./recommendation-planner.css";
import "./recommendation-nutrition-budget.css";
import "./recipe-preferences.css";
import "./meal-plan-fit.css";
import "./visual-polish.css";
import "./ux-foundation.css";
import "./ux-planning.css";
import "./ux-shopping.css";
import "./ux-adaptation.css";
import "./print.css";
import { ThemeProvider } from "./theme";

const root = document.getElementById("root");
if (root === null) {
  throw new Error("NutriFlow web root element was not found.");
}

createRoot(root).render(
  <StrictMode>
    <ThemeProvider>
      <I18nProvider>
        <AccountAccess />
      </I18nProvider>
    </ThemeProvider>
  </StrictMode>,
);

import "./ux-workflow.css";
import "./weekly-matrix.css";
import "./next-meal-hero.css";
import "./week-reference.css";
import "./shell-prototype.css";
import "./screen-reference.css";
import "./viewport-density.css";
import "./compact-desktop-reference.css";
import "./touch-layout.css";
