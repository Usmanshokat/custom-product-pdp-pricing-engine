# Made-to-Measure Curtain Configurator (Shopify Dawn)

A product page section for a made-to-measure curtain. The customer enters a width and picks a drop; the page works out the pricing tier, the number of fabric panels and the price as they type, then adds the product to the cart with the configuration attached.

Built on Dawn with Liquid and plain ES6 (a `<curtain-configurator>` custom element). No jQuery or other libraries.

## Files

| File | Purpose |
| --- | --- |
| `sections/curtain-configurator.liquid` | The product section: media, title, Width/Drop inputs, live price, Add to cart. Prints the product's pricing tiers as JSON for the script. |
| `assets/curtain-configurator.js` | The `<curtain-configurator>` element: validation, tier lookup, price calculation, `/cart/add.js` and the cart refresh. |
| `assets/curtain-configurator.css` | Small layout styles on top of Dawn's. |
| `templates/product.curtain.json` | Product template that uses the section. Assign it to the curtain product. |

## Shopify Admin setup (fresh store)

### 1. Metaobject definition

Settings → Custom data → Metaobjects → Add definition.

- Name: **Curtain Pricing Tier** (type `curtain_pricing_tier`)
- Fields:

| Key | Type |
| --- | --- |
| `min_width` | Integer (cm) |
| `max_width` | Integer (cm) |
| `panels_required` | Integer |
| `base_price` | Decimal or Money |
| `price_per_drop_tier` | Decimal or Money |

Turn on **Storefronts** access for the definition so Liquid can read it.

### 2. Entries

Add one entry per width range, for example:

| min_width | max_width | panels_required |
| --- | --- | --- |
| 50 | 120 | 1 |
| 121 | 240 | 2 |
| 241 | 360 | 3 |

Set `base_price` and `price_per_drop_tier` on each. Ranges must not overlap. Use whole centimetres, and leave no gaps if every width in the overall range should be sellable.

### 3. Product metafield

Settings → Custom data → Products → Add definition.

- Namespace and key: `custom.curtain_pricing_tiers`
- Type: Metaobject → Curtain Pricing Tier → **List of entries**

### 4. Product

- Create the curtain product. Its first available variant is the one added to the cart.
- Fill the **Curtain Pricing Tiers** metafield with the tier entries.
- Set the theme template to **product.curtain**.

The drop options are a section setting (`150,200,250` by default) and can be changed in the theme editor.

## Pricing calculation

```
tier        = the tier where min_width ≤ width ≤ max_width
drop_step   = position of the chosen drop in the drop options, starting at 0
final_price = base_price + price_per_drop_tier × drop_step
```

With the default drops, 150 cm is step 0, 200 cm is step 1 and 250 cm is step 2. So the shortest drop costs exactly `base_price`, and each longer preset adds one `price_per_drop_tier`.

`panels_required` is **not** part of the price. It is a manufacturing figure, sent with the order as the private property `_fabric_panels`.

- The allowed width range (the input's `min`/`max`) is the lowest `min_width` and highest `max_width` of the product's tiers, so nothing about ranges is hardcoded.
- Widths must be whole centimetres. A width outside the range, or one that matches no tier, shows an error and disables Add to cart.
- Prices are converted to integer cents in Liquid, so the JavaScript only adds and multiplies integers (no floating-point rounding issues).

## Cart serialization

Add to cart sends JSON to Shopify's native Ajax Cart API, `POST /cart/add.js`:

```json
{
  "id": 1234567890,
  "quantity": 1,
  "properties": {
    "Width": "180cm",
    "Drop": "200cm",
    "_fabric_panels": "2"
  },
  "sections": "cart-notification-product,cart-notification-button,cart-icon-bubble",
  "sections_url": "/products/made-to-measure-curtain"
}
```

- **Variant.** The product's selected (or first available) variant. Fabric panels are never a variant, so the customer cannot choose them.
- **Width and Drop** are public line item properties, so the customer sees them in the cart and on the order.
- **`_fabric_panels`** starts with an underscore. Dawn's cart, cart drawer and cart notification skip such properties, and Shopify hides them from customers at checkout and in notifications. The value stays on the line item in the order JSON for fulfilment.
- Two lines with the same variant but different Width/Drop stay separate lines, because their properties differ.
- **Section Rendering API.** The request also asks for the sections of Dawn's cart drawer or cart notification (whichever is enabled), using Dawn's own `getSectionsToRender()`. The response is passed to that component's `renderContents()`, so the cart refreshes and opens without reloading the page. If the theme's cart type is "Page", the shopper is sent to `/cart` instead.

## Limitation: the cart charges the variant price

The theme can calculate and display the made-to-measure price, but Shopify's native Ajax Cart API does not allow a theme to override a variant's actual line-item price. A production implementation requiring the calculated amount to become the authoritative checkout price would require server-side pricing logic such as an appropriate Shopify Cart Transform/Function architecture, subject to the store's Shopify plan and capabilities.

In this build the cart and checkout therefore show the variant's own price. The configured Width, Drop and `_fabric_panels` are kept on the line item. The calculated price is never faked in the cart, so the cart always agrees with checkout.

## Not included yet

Fabric/colour swatches are not built yet. When they are, they will select a real product variant (e.g. Colour) that this section already sends as `id`.
