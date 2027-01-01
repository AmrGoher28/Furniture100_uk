/// <reference types="npm:@types/react@18.3.1" />
import * as React from "npm:react@18.3.1";
import { Body, Button, Container, Head, Html, Img, Preview } from "npm:@react-email/components@0.0.22";
import type { TemplateEntry } from "./registry.ts";

interface OfferCounterProps {
  productTitle?: string;
  originalPrice?: string;
  offerAmount?: string;
  counterAmount?: string;
  productUrl?: string;
}
const shop = "https://furniture100.co.uk";
const inbox = "hello@furniture100.co.uk";
const photo = "https://cdn.shopify.com/s/files/1/1023/1591/7646/files/january-sofa.webp?v=1798798015";
const font = "'Helvetica Neue', Helvetica, Arial, sans-serif";
const wine = "#45151e";
const ivory = "#fffbf5";
const pound = (value?: string) => {
  const n = Number(value);
  return n > 0 && Number.isFinite(n)
    ? "£" + n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : "";
};
const nameOf = (value?: string) =>
  typeof value === "string" && value.trim()
    ? value
        .replace(/[\u0000-\u001f\u007f]+/g, " ")
        .trim()
        .slice(0, 200)
    : "your item";

function OfferCounterEmail({ productTitle, originalPrice, offerAmount, counterAmount }: OfferCounterProps) {
  const item = nameOf(productTitle);
  const listed = pound(originalPrice);
  const offered = pound(offerAmount);
  const proposed = pound(counterAmount);
  const message = proposed
    ? "Hello Furniture100,\r\n\r\nI’d like to go ahead at " +
      proposed +
      " per item for " +
      item +
      ". Please send me a secure checkout link for the quantity I requested.\r\n\r\nThank you."
    : "Hello Furniture100, please confirm the proposed price for " + item + ".";
  const contact =
    "mailto:" +
    inbox +
    "?subject=" +
    encodeURIComponent("Counteroffer for " + item) +
    "&body=" +
    encodeURIComponent(message);
  const cell = { fontSize: "15px", lineHeight: "23px", padding: "4px 0", color: "#514342" };
  const price = { ...cell, fontWeight: 600, color: "#251618" };
  return (
    <Html lang="en-GB" dir="ltr">
      <Head>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <style>{`
          body,table,td,a{-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%}
          table{border-spacing:0}img{display:block;border:0;height:auto}
          @media only screen and (max-width:600px){
            .outer{padding:0!important}.mast{padding:15px 0!important}.brand{font-size:23px!important}
            .banner{padding:24px 16px!important}.headline{font-size:36px!important;line-height:40px!important;letter-spacing:-1.6px!important}
            .intro{font-size:15px!important;line-height:22px!important}.detail{padding:24px 20px!important}
            .title{font-size:19px!important;line-height:24px!important}.newprice{font-size:25px!important}
          }
          @media only screen and (max-width:365px){.headline{font-size:31px!important;line-height:36px!important}.newprice{font-size:22px!important}}
        `}</style>
      </Head>
      <Preview>
        {proposed
          ? "We can offer " + proposed + " per item. Review the price and request a checkout link."
          : "Contact our team about your offer."}
      </Preview>
      <Body style={{ backgroundColor: "#f2efeb", color: "#251618", fontFamily: font, margin: 0 }}>
        <div className="outer" style={{ padding: "28px 8px" }}>
          <Container
            style={{ margin: "0 auto", maxWidth: "640px", width: "100%", backgroundColor: "#fff", fontFamily: font }}
          >
            <table role="presentation" cellPadding="0" cellSpacing="0" width="100%" style={{ tableLayout: "fixed" }}>
              <tbody>
                <tr>
                  <td align="center" className="mast" style={{ backgroundColor: ivory, padding: "20px 0" }}>
                    <a
                      href={shop}
                      className="brand"
                      aria-label="Furniture100"
                      style={{
                        color: "#111",
                        textDecoration: "none",
                        fontSize: "26px",
                        fontWeight: 700,
                        lineHeight: "32px",
                        letterSpacing: "-1.25px",
                      }}
                    >
                      <span
                        style={{
                          display: "inline-block",
                          textAlign: "center",
                          verticalAlign: "2px",
                          fontSize: "22px",
                          letterSpacing: 0,
                          width: "31px",
                          lineHeight: "31px",
                          borderRadius: "10px",
                          backgroundColor: "#111",
                          color: "white",
                          marginRight: "3px",
                        }}
                      >
                        F
                      </span>
                      urniture<span style={{ color: "#686872" }}>100</span>
                    </a>
                  </td>
                </tr>
                <tr>
                  <td style={{ backgroundColor: wine, fontSize: 0, lineHeight: 0 }}>
                    <Img
                      alt=""
                      src={photo}
                      width="640"
                      height="360"
                      style={{ display: "block", width: "100%", height: "auto" }}
                    />
                  </td>
                </tr>
                <tr>
                  <td align="center" className="banner" style={{ backgroundColor: ivory, padding: "28px 32px 32px" }}>
                    <p
                      style={{
                        margin: "0 0 10px",
                        fontSize: "11px",
                        lineHeight: "16px",
                        letterSpacing: "2px",
                        color: "#6e3940",
                      }}
                    >
                      MAKE AN OFFER
                    </p>
                    <h1
                      className="headline"
                      style={{
                        margin: 0,
                        fontSize: "46px",
                        fontWeight: 500,
                        letterSpacing: "-2px",
                        lineHeight: "52px",
                      }}
                    >
                      Our <i style={{ fontFamily: "Georgia,serif", fontWeight: 400 }}>counteroffer.</i>
                    </h1>
                    <p
                      className="intro"
                      style={{
                        margin: "10px auto 0",
                        maxWidth: "396px",
                        color: "#514342",
                        fontSize: "16px",
                        lineHeight: "24px",
                      }}
                    >
                      {proposed
                        ? "Thank you for your offer. We can meet you at " + proposed + " per item."
                        : "Please contact us to confirm your price."}
                    </p>
                  </td>
                </tr>
                <tr>
                  <td className="detail" style={{ padding: "30px 32px 26px" }}>
                    <p
                      style={{
                        fontSize: "10px",
                        lineHeight: "16px",
                        fontWeight: 600,
                        letterSpacing: "2px",
                        color: "#6e3940",
                        margin: "0 0 8px",
                      }}
                    >
                      YOUR SELECTION
                    </p>
                    <h2
                      className="title"
                      style={{
                        margin: "0 0 18px",
                        fontSize: "23px",
                        fontWeight: 600,
                        letterSpacing: "-.5px",
                        lineHeight: "28px",
                        overflowWrap: "anywhere",
                      }}
                    >
                      {item}
                    </h2>
                    <table width="100%" cellPadding="0" cellSpacing="0">
                      <tbody>
                        {listed && (
                          <tr>
                            <td style={cell}>Listed price per item</td>
                            <td align="right" style={price}>
                              {listed}
                            </td>
                          </tr>
                        )}
                        {offered && (
                          <tr>
                            <td style={cell}>Your offer per item</td>
                            <td align="right" style={price}>
                              {offered}
                            </td>
                          </tr>
                        )}
                        {proposed && (
                          <tr>
                            <td colSpan={2} style={{ padding: "12px 0 0" }}>
                              <div style={{ borderTop: "1px solid #dedcd7" }} />
                            </td>
                          </tr>
                        )}
                        {proposed && (
                          <tr>
                            <td style={{ fontSize: "16px", fontWeight: 600, padding: "18px 0" }}>Our price per item</td>
                            <td
                              className="newprice"
                              align="right"
                              style={{
                                fontSize: "30px",
                                letterSpacing: "-1px",
                                fontWeight: 600,
                                padding: "18px 0",
                                color: wine,
                              }}
                            >
                              {proposed}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                    <div style={{ textAlign: "center", backgroundColor: wine, borderRadius: "40px" }}>
                      <Button
                        href={contact}
                        style={{
                          display: "block",
                          padding: "17px 8px",
                          color: "#fff",
                          textDecoration: "none",
                          fontSize: "15px",
                          fontWeight: 600,
                          lineHeight: "20px",
                          textAlign: "center",
                        }}
                      >
                        {proposed ? "Request my checkout link →" : "Contact Furniture100 →"}
                      </Button>
                    </div>
                    <p
                      style={{
                        margin: "14px auto 0",
                        maxWidth: "430px",
                        textAlign: "center",
                        fontSize: "14px",
                        lineHeight: "21px",
                        color: "#514342",
                      }}
                    >
                      {proposed
                        ? "This opens an email to our team. Send it from the address you used for your offer. We’ll check availability and send you a secure checkout link."
                        : "Please use the email address you used for your offer."}
                    </p>
                  </td>
                </tr>
                <tr>
                  <td
                    align="center"
                    style={{
                      padding: "22px 20px",
                      borderTop: "1px solid #dedcd7",
                      backgroundColor: ivory,
                      color: "#514342",
                      fontSize: "14px",
                      lineHeight: "22px",
                    }}
                  >
                    <strong style={{ color: "#251618" }}>Any questions?</strong>
                    <br />
                    Email{" "}
                    <a style={{ color: wine }} href={"mailto:" + inbox}>
                      {inbox}
                    </a>
                    .<p style={{ margin: "10px 0 0", fontSize: "13px" }}>Discount codes don’t apply to offers.</p>
                  </td>
                </tr>
              </tbody>
            </table>
          </Container>
        </div>
      </Body>
    </Html>
  );
}
export const template = {
  component: OfferCounterEmail,
  subject: (data: Record<string, unknown>) =>
    "Our counteroffer for " +
    nameOf(typeof data.productTitle === "string" ? data.productTitle : undefined) +
    " | Furniture100",
  displayName: "Offer counter",
  previewData: {
    productTitle: "Oak Dining Table",
    originalPrice: "899.00",
    offerAmount: "650.00",
    counterAmount: "750.00",
    productUrl: "https://furniture100.co.uk/product/oak-dining-table",
  },
} satisfies TemplateEntry;
