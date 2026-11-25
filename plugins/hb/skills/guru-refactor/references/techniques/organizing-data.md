# Organizing Data

> **Source**: a paraphrase of <https://refactoring.guru/refactoring/techniques/organizing-data> and the page of each technique. This file copies no text. Each entry gives the link to its source page.

These techniques help you handle data. They replace primitive values with the rich functionality of classes. Another important result is simpler associations between classes. Then the classes are easier to move to other programs and to use again.

Each **Fixes smells** item names a smell in [../smells.md](../smells.md).

## Contents

- [Change Value to Reference](#change-value-to-reference)
- [Change Reference to Value](#change-reference-to-value)
- [Duplicate Observed Data](#duplicate-observed-data)
- [Self Encapsulate Field](#self-encapsulate-field)
- [Replace Data Value with Object](#replace-data-value-with-object)
- [Replace Array with Object](#replace-array-with-object)
- [Change Unidirectional Association to Bidirectional](#change-unidirectional-association-to-bidirectional)
- [Change Bidirectional Association to Unidirectional](#change-bidirectional-association-to-unidirectional)
- [Encapsulate Field](#encapsulate-field)
- [Encapsulate Collection](#encapsulate-collection)
- [Replace Magic Number with Symbolic Constant](#replace-magic-number-with-symbolic-constant)
- [Replace Type Code with Class](#replace-type-code-with-class)
- [Replace Type Code with Subclasses](#replace-type-code-with-subclasses)
- [Replace Type Code with State/Strategy](#replace-type-code-with-statestrategy)
- [Replace Subclass with Fields](#replace-subclass-with-fields)

## Change Value to Reference

- **Problem**: You have many equal instances of one class. You must replace them with one object.
- **Solution**: Change the equal objects into one reference object.
- **Why**:
  - In many systems, each object is in one of two categories:
    - **References**: one object in the program matches one real-world object. Usually such objects are accounts, orders, products, and similar items.
    - **Values**: many objects in the program match one real-world object. Examples are dates, phone numbers, addresses, and colors.
  - The choice between a reference and a value is not always clear. Sometimes a simple value has a small quantity of data that does not change. Later, the value must get data that can change, and each access to the object must see these changes. Then you must change the value into a reference.
- **Steps**:
  1. Apply [Replace Constructor with Factory Method](simplifying-method-calls.md#replace-constructor-with-factory-method) to the class that will give the references.
  2. Decide which object gives access to the references. When you need an object, do not create a new one. Get it from a storage object or from a static dictionary field.
  3. Decide if you create the references before use or dynamically when necessary. If you create them before use, make sure that the program loads them before it uses them.
  4. Make the factory method return a reference. If you create the objects before use, decide how to handle a request for an object that does not exist. Possibly you also need [Rename Method](simplifying-method-calls.md#rename-method) to show that the method returns only existing objects.
- **Example**:

  Before:

  ```text
  class Rental
      field movie
      constructor(title)
          movie = new Movie(title)

  class Movie
      field title
      constructor(title)
  ```

  After:

  ```text
  class Rental
      field movie
      constructor(title)
          movie = Movie.get(title)

  class Movie
      static field registry: Dictionary
      field title
      static method get(title)
          return registry[title]
  ```

- **Benefits**:
  - One object contains all the most recent information about an entity. If one part of the program changes the object, the other parts that use the object can see the changes.
- **Drawbacks**:
  - References are much harder to implement.
- **Related**:
  - Opposite: [Change Reference to Value](#change-reference-to-value)
- **Source**: <https://refactoring.guru/change-value-to-reference>

## Change Reference to Value

- **Problem**: A reference object is too small and changes too rarely. The management of its life cycle is not worth the work.
- **Solution**: Change it into a value object.
- **Why**:
  - Possibly you want a value because references are inconvenient. You must manage references:
    - You must always get each necessary object from storage.
    - References in memory can be inconvenient to use.
    - On distributed and parallel systems, references are especially difficult to use, in comparison with values.
  - Values are especially useful if you prefer objects that cannot change to objects with a state that can change during their life.
- **Steps**:
  1. Make the object unchangeable. It must have no setters and no other methods that change its data or state. [Remove Setting Method](simplifying-method-calls.md#remove-setting-method) can help. Only the constructor should assign data to the fields of a value object.
  2. Create a method that compares two values.
  3. Check if you can remove the factory method and make the constructor of the object public.
- **Example**:

  Before:

  ```text
  class Shipment
      field unit
      constructor(code)
          unit = WeightUnit.get(code)

  class WeightUnit
      static field registry: Dictionary
      field code
      static method get(code)
          return registry[code]
      method setCode(value)
  ```

  After:

  ```text
  class Shipment
      field unit
      constructor(code)
          unit = new WeightUnit(code)

  class WeightUnit
      field code
      constructor(code)
      method equals(other)
          return code == other.code
  ```

- **Benefits**:
  - Objects should be unchangeable. This is an important property. Each query for the value of an object should give the same result. If this is true, many objects can represent the same thing with no problems.
  - Values are much easier to implement.
- **Drawbacks**:
  - If a value can change, make sure that a change to one object also updates the other objects that represent the same entity. This is so much work that a reference is easier for this purpose.
- **Related**:
  - Opposite: [Change Value to Reference](#change-value-to-reference)
- **Source**: <https://refactoring.guru/change-reference-to-value>

## Duplicate Observed Data

- **Problem**: Classes that control the GUI keep domain data.
- **Solution**: Move the data to separate classes. Make sure that the domain class and the GUI stay connected and synchronized.
- **Why**:
  - You want several interface views of the same data, for example a desktop application and a mobile application. If you do not separate the GUI from the domain, it is very difficult to prevent duplicate code and many errors.
  - This technique implements the [Observer](../../../guru-patterns/references/observer.md) pattern.
- **Steps**:
  1. In the GUI class, hide direct access to the domain data. The best tool for this is [Self Encapsulate Field](#self-encapsulate-field). It gives getters and setters for the data.
  2. In the event handlers of the GUI class, use the setters to set new field values. Then you can send these values to the related domain object.
  3. Make a domain class, and copy into it the necessary fields of the GUI class. Then add getters and setters for all these fields.
  4. Apply the Observer pattern to the two classes:
     - In the domain class, add an array that keeps the observer objects, which are the GUI objects. Also add methods that register, remove, and notify observers.
     - In the GUI class, add a field for a reference to the domain class. Also add an `update()` method that reacts to changes in the domain object and updates the GUI fields. The method must set the values directly, so that no recursion occurs.
     - In the constructor of the GUI class, create an instance of the domain class and keep it in the new field. Register the GUI object as an observer of the domain object.
     - In the setters of the domain class fields, call the method that notifies the observer, which is the update method of the GUI class. This call sends the new values to the GUI.
     - Update each setter of a GUI class field. It must set the new value directly in the domain object. If these setters use a setter of the domain class, infinite recursion occurs. Make sure that they do not.
- **Example**:

  Before:

  ```text
  class OrderForm
      field quantityBox: TextBox
      field priceBox: TextBox
      field totalBox: TextBox
      method onQuantityChanged()
          totalBox.text = quantityBox.value * priceBox.value
  ```

  After:

  ```text
  class OrderForm
      field order: OrderLine
      field quantityBox, priceBox, totalBox: TextBox
      method onQuantityChanged()
          order.setQuantity(quantityBox.value)
      method update()
          totalBox.text = order.total

  class OrderLine
      field quantity, price, total
      field observers: List
      method setQuantity(value)
          quantity = value
          total = quantity * price
          notify each observer
  ```

- **Benefits**:
  - Business logic classes and presentation classes get separate responsibilities. This agrees with the *Single Responsibility Principle*. The program is easier to read and understand.
  - A new interface view needs only new presentation classes. The business logic code does not change. This agrees with the *Open/Closed Principle*.
  - The business logic and the interfaces can have different developers.
- **Drawbacks**:
  - In its classic form, the technique uses the Observer pattern. You cannot apply it to web applications that create all classes again between queries to the web server.
  - But the general principle, which moves business logic to separate classes, can be correct for web applications too. Then you use different techniques. The choice depends on the design of your system.
- **Fixes smells**: [Large Class](../smells.md#large-class)
- **Source**: <https://refactoring.guru/duplicate-observed-data>

## Self Encapsulate Field

- **Problem**: Code in a class accesses the private fields of the class directly.
- **Solution**: Create a getter and a setter for the field. Access the field only through them.
- **Why**:
  - This technique is different from the usual [Encapsulate Field](#encapsulate-field). Self Encapsulate Field applies to a private field.
  - Sometimes direct access to a private field in a class is not flexible enough. Possibly you want to set the value of a field at the first query. Or you want to do operations on new values when the code assigns them. Or you want to do these things differently in subclasses.
- **Steps**:
  1. Create a getter for the field, and a setter if you need one. Make them `protected` or `public`.
  2. Find all direct uses of the field. Replace them with calls to the getter and the setter.
- **Example**:

  Before:

  ```text
  class Temperature
      private field celsius
      method fahrenheit()
          return celsius * 9 / 5 + 32
      method warm(degrees)
          celsius = celsius + degrees
  ```

  After:

  ```text
  class Temperature
      private field celsius
      protected method getCelsius()
          return celsius
      protected method setCelsius(value)
          celsius = value
      method fahrenheit()
          return getCelsius() * 9 / 5 + 32
      method warm(degrees)
          setCelsius(getCelsius() + degrees)
  ```

- **Benefits**:
  - *Indirect access to fields* means that code uses access methods (getters and setters) for a field. It gives much more flexibility than *direct access to fields*:
    - You can do complex operations when the code sets or reads the data in the field. Getters and setters make *lazy initialization* and *checks of field values* easy to implement.
    - More importantly, subclasses can override the getters and setters.
  - You can choose to implement no setter for a field. Then only the constructor sets the field value, and the field does not change during the full life of the object.
- **Drawbacks**:
  - Direct access to fields makes code simpler and better looking, but less flexible.
- **Related**:
  - Similar: [Encapsulate Field](#encapsulate-field). That technique hides public fields and gives getters and setters for them.
  - Helps: [Duplicate Observed Data](#duplicate-observed-data), [Replace Type Code with Subclasses](#replace-type-code-with-subclasses), [Replace Type Code with State/Strategy](#replace-type-code-with-statestrategy)
- **Source**: <https://refactoring.guru/self-encapsulate-field>

## Replace Data Value with Object

- **Problem**: A data field in a class, or in a group of classes, has its own behavior and related data.
- **Solution**: Create a new class. Move the old field and its behavior into it. Keep an object of the new class in the original class.
- **Why**:
  - This technique is mostly a special case of [Extract Class](moving-features-between-objects.md#extract-class). The difference is the reason for the refactoring.
  - In Extract Class, one class has different responsibilities, and you want to divide them.
  - In this technique, a primitive field, such as a number or a string, is not simple now because the program grew. Now related data and behaviors belong to the field. These fields alone are not a problem. But the same field with its behaviors can be in several classes at the same time. This makes duplicate code.
  - Thus you create a new class and move into it the field, its related data, and its behaviors.
- **Steps**:
  1. Before you start, look for direct references to the field in the class. If there are some, use [Self Encapsulate Field](#self-encapsulate-field) to hide the field in the original class.
  2. Make a new class. Copy the field and its getter to it. Also create a constructor that takes the simple value of the field. The class has no setter, because each new field value that the original class gets creates a new value object.
  3. Make the new class the type of the field in the original class.
  4. In the getter of the original class, call the getter of the related object.
  5. Make the setter create a new value object. If the constructor set initial values for the field before, possibly the constructor must also create a new object.
  6. Next step: after this technique, it is wise to apply [Change Value to Reference](#change-value-to-reference) to the field that contains the object. Then the field keeps a reference to one object for each value, not dozens of objects for the same value. You need this most often when one object must represent one real-world object, such as an account, an order, or a document. But this approach is not useful for objects such as dates, money, or ranges.
- **Example**:

  Before:

  ```text
  class Shipment
      field postcode: String
      method zone()
          return postcode.substring(0, 2)

  class Invoice
      field postcode: String
      method zone()
          return postcode.substring(0, 2)
  ```

  After:

  ```text
  class Shipment
      field postcode: Postcode

  class Invoice
      field postcode: Postcode

  class Postcode
      field value: String
      constructor(value)
      method getValue()
      method zone()
          return value.substring(0, 2)
  ```

- **Benefits**:
  - The classes are more coherent internally. The data and the related behaviors are in one class.
- **Related**:
  - Similar: [Extract Class](moving-features-between-objects.md#extract-class), [Introduce Parameter Object](simplifying-method-calls.md#introduce-parameter-object), [Replace Array with Object](#replace-array-with-object), [Replace Method with Method Object](composing-methods.md#replace-method-with-method-object). The last technique does the same thing with the code of a method.
- **Fixes smells**: [Duplicate Code](../smells.md#duplicate-code)
- **Source**: <https://refactoring.guru/replace-data-value-with-object>

## Replace Array with Object

- **Problem**: An array contains different types of data.
- **Solution**: Use an object in place of the array. The object has a separate field for each element.
- **Why**:
  - This technique is a special case of [Replace Data Value with Object](#replace-data-value-with-object).
  - Arrays are very good for data and collections of one type. But some code uses an array as a set of numbered boxes, for example a name in box 1 and an address in box 14. Such code causes very bad failures when someone puts an item in the wrong box. It also costs you time to find out which data is in which box.
- **Steps**:
  1. Create a new class for the data from the array. Put the array in the class as a public field.
  2. In the original class, add a field that keeps an object of the new class. Also create the object itself where the original code creates the array.
  3. Add access methods for the array elements to the new class, one at a time. Give each method a name that shows what it does. Also, in the main code, replace each use of that array element with a call to the related access method.
  4. When all elements have access methods, make the array private.
  5. Add one private field to the class for each array element. Then make the access methods use these fields in place of the array.
  6. When all data is in the fields, remove the array.
- **Example**:

  Before:

  ```text
  score = new Array(2)
  score[0] = "Ada"
  score[1] = 42
  print(score[0] + ": " + score[1])
  ```

  After:

  ```text
  class Score
      private field player
      private field points
      method getPlayer(), setPlayer(value)
      method getPoints(), setPoints(value)

  score = new Score()
  score.setPlayer("Ada")
  score.setPoints(42)
  print(score.getPlayer() + ": " + score.getPoints())
  ```

- **Benefits**:
  - The new class can contain all related behaviors that the main class or other places had before.
  - It is much easier to document the fields of a class than the elements of an array.
- **Related**:
  - Similar: [Replace Data Value with Object](#replace-data-value-with-object)
- **Fixes smells**: [Primitive Obsession](../smells.md#primitive-obsession)
- **Source**: <https://refactoring.guru/replace-array-with-object>

## Change Unidirectional Association to Bidirectional

- **Problem**: Two classes must each use the features of the other class. But the association between them is unidirectional.
- **Solution**: Give the class that needs it the missing association.
- **Why**:
  - At first, the association between the classes was unidirectional. Later, the client code needed access to both ends of the association.
- **Steps**:
  1. Add a field that keeps the reverse association.
  2. Decide which class is "dominant". This class contains the methods that make or update the association when code adds or changes elements. These methods set the association in their own class. They also call utility methods that set the association in the associated object.
  3. In the "non-dominant" class, create a utility method that sets the association. The method should fill the field with the values of its parameters. Give the method a clear name, so that nobody uses it later for a different purpose.
  4. Sometimes the old methods that control the unidirectional association are in the "dominant" class. Then add to them calls to the utility methods of the associated object.
  5. If the old methods that control the association are in the "non-dominant" class, add the same methods to the "dominant" class. Make the old methods call them and delegate the work to them.
- **Example**:

  Before:

  ```text
  class Comment
      field post
      method setPost(newPost)
          post = newPost

  class Post
      field title
  ```

  After:

  ```text
  class Comment
      field post
      method setPost(newPost)
          if post != null
              post.friendComments().remove(this)
          post = newPost
          newPost.friendComments().add(this)

  class Post
      field title
      field comments: Set
      method friendComments()   // only for Comment.setPost
          return comments
  ```

- **Benefits**:
  - A class that needs a reverse association can calculate it. But if the calculation is complex, it is better to keep the reverse association.
- **Drawbacks**:
  - It is much more difficult to implement and maintain a bidirectional association than a unidirectional association.
  - Bidirectional associations make the classes depend on each other. With a unidirectional association, you can use one of the classes without the other.
- **Related**:
  - Opposite: [Change Bidirectional Association to Unidirectional](#change-bidirectional-association-to-unidirectional)
- **Source**: <https://refactoring.guru/change-unidirectional-association-to-bidirectional>

## Change Bidirectional Association to Unidirectional

- **Problem**: Two classes have a bidirectional association. But one of the classes does not use the features of the other class.
- **Solution**: Remove the association that no code uses.
- **Why**:
  - Usually a bidirectional association is harder to maintain than a unidirectional association. It needs more code to create and remove the related objects correctly. Thus the program is more complex.
  - Also, a bidirectional association with a bad implementation can cause problems for garbage collection. Then unused objects fill the memory.
  - For example, the garbage collector removes from memory each object that no other object refers to. The program creates a pair of objects, such as `Student` and `Course`, uses them, and then leaves them. But the objects stay in memory, because they still refer to each other. This problem is becoming less important. Modern programming languages now find unused object references automatically and remove them from memory.
  - The classes also depend on each other. In a bidirectional association, each class must know about the other class, so you cannot use them separately. If there are many such associations, different parts of the program depend too much on each other. Then a change in one part can affect other parts.
- **Steps**:
  1. Make sure that one of these conditions is true for the classes:
     - No code uses the association.
     - The code can get the associated object in a different way, for example with a database query.
     - The methods that use the associated object can get it as an argument.
  2. In each place that uses the field with the association, use a parameter or a method call that gets the object in a different way. The choice depends on your situation.
  3. Remove the code that puts the associated object in the field.
  4. Remove the field, which is now unused.
- **Example**:

  Before:

  ```text
  class Ticket
      field event
      method eventName()
          return event.name

  class Event
      field name
      field tickets: Set
      method addTicket(ticket)
          tickets.add(ticket)
          ticket.event = this
  ```

  After:

  ```text
  class Ticket
      field event
      constructor(event)
          this.event = event
      method eventName()
          return event.name

  class Event
      field name
  ```

- **Benefits**:
  - The class that does not need the relation becomes simpler. Less code needs less maintenance.
  - The classes depend less on each other. Independent classes are easier to maintain, because a change to one class affects only that class.
- **Related**:
  - Opposite: [Change Unidirectional Association to Bidirectional](#change-unidirectional-association-to-bidirectional)
- **Fixes smells**: [Inappropriate Intimacy](../smells.md#inappropriate-intimacy)
- **Source**: <https://refactoring.guru/change-bidirectional-association-to-unidirectional>

## Encapsulate Field

- **Problem**: A class has a public field.
- **Solution**: Change the field to private. Create access methods for it.
- **Why**:
  - *Encapsulation*, the ability to hide the data of an object, is one of the main principles of object-oriented programming. Without it, all objects are public. Other objects can then read and change the data of your object with no checks at all. The data is separate from its related behaviors. The program parts are less modular, and maintenance becomes more difficult.
- **Steps**:
  1. Create a getter and a setter for the field.
  2. Find all uses of the field. Replace each read of the field value with a call to the getter. Replace each write of a new value with a call to the setter.
  3. When no direct use of the field remains, make the field private.
  4. Next step: this technique is only the first step to bring data and its related behaviors closer together. After you create the simple access methods, examine the places that call them again. Possibly the code at these places fits better in the access methods.
- **Example**:

  Before:

  ```text
  class Rectangle
      public field width

  function grow(rect)
      rect.width = rect.width * 2
  ```

  After:

  ```text
  class Rectangle
      private field width
      method getWidth()
          return width
      method setWidth(value)
          width = value

  function grow(rect)
      rect.setWidth(rect.getWidth() * 2)
  ```

- **Benefits**:
  - Sometimes the data and the behavior of a component are closely related and stay together in the code. Then the component is much easier to maintain and develop.
  - You can also do complex operations that relate to the access to object fields.
- **Drawbacks**:
  - In some cases, encapsulation is not a good idea because of performance. These cases are rare, but when they occur, they are very important.
  - For example, a graphics editor has objects with x and y coordinates. These fields will probably not change in the future. Also, the program has very many objects with these fields. Then direct access to the coordinate fields saves many processor cycles that calls to access methods would use.
  - The `Point` class in Java is an example of this rare case. All fields of this class are public.
- **Related**:
  - Similar: [Self Encapsulate Field](#self-encapsulate-field). That technique creates getters and setters for a field and uses them in place of direct access in the methods of the class itself.
- **Fixes smells**: [Data Class](../smells.md#data-class)
- **Source**: <https://refactoring.guru/encapsulate-field>

## Encapsulate Collection

- **Problem**: A class has a collection field with a simple getter and setter.
- **Solution**: Make the value that the getter returns read-only. Create methods that add and remove elements of the collection.
- **Why**:
  - A field of a class contains a collection of objects, such as an array, a list, a set, or a vector. The class has a usual getter and setter for the collection.
  - But a collection needs a slightly different protocol than other data types. The getter should not return the collection object itself. Otherwise, clients can change its contents, and the owner class does not know about it. Also, clients see too much of the internal data structure. The getter should return a value that does not allow changes and does not show too much about the structure.
  - Also, no method should assign a value to the collection. In its place, there should be operations that add and remove elements. Then the owner object controls the addition and removal of elements.
  - Such a protocol encapsulates a collection correctly. Finally, this decreases the coupling between the client code and the owner class.
- **Steps**:
  1. Create methods that add and remove elements of the collection. Their parameters must be elements of the collection.
  2. If the constructor of the class does not set the field, give the field an empty collection as its initial value.
  3. Find the calls to the setter of the collection field. Change the setter so that it uses the add and remove operations. Or make the client code call these operations. A setter can only replace all elements of the collection with other elements. Thus it can be a good idea to rename the setter to `replace` with [Rename Method](simplifying-method-calls.md#rename-method).
  4. Find all calls to the getter after which the code changes the collection. Change that code so that it uses the new add and remove methods.
  5. Make the getter return a read-only view of the collection.
  6. Examine the client code that uses the collection. Look for code that would fit better in the collection class itself.
- **Example**:

  Before:

  ```text
  class Playlist
      field songs: List
      method getSongs()
          return songs
      method setSongs(list)
          songs = list

  client:
      playlist.getSongs().add(song)
  ```

  After:

  ```text
  class Playlist
      field songs: List = empty list
      method getSongs()
          return read-only view of songs
      method addSong(song)
          songs.add(song)
      method removeSong(song)
          songs.remove(song)

  client:
      playlist.addSong(song)
  ```

- **Benefits**:
  - The class encapsulates the collection field. The getter returns a copy of the collection. Thus code cannot change or overwrite the elements by accident without the knowledge of the class that owns the collection.
  - If a primitive type, such as an array, contains the elements, you create more convenient methods to work with the collection.
  - If a non-primitive container, such as a standard collection class, contains the elements, the encapsulation lets you limit access to some standard collection methods. For example, you can prevent the addition of new elements.
- **Fixes smells**: [Data Class](../smells.md#data-class)
- **Source**: <https://refactoring.guru/encapsulate-collection>

## Replace Magic Number with Symbolic Constant

- **Problem**: The code uses a number that has a specific meaning.
- **Solution**: Replace the number with a constant. Give the constant a readable name that explains the meaning of the number.
- **Why**:
  - A magic number is a numeric value in the source code that has no clear meaning. This "anti-pattern" makes the program harder to understand and to refactor.
  - It is even more difficult to change a magic number. A find-and-replace operation does not work, because the same number can have different purposes in different places. Thus you must check each line of code that uses the number.
  - Not all numbers are magic. If the purpose of a number is clear, do not replace it. A usual example is the start value 0 of a loop counter.
  - Alternatives:
    - Sometimes a method call can replace a magic number. For example, a magic number can give the number of elements in a collection. Do not use that number to find the last element. Use the standard method that gives the length of the collection.
    - Sometimes code uses magic numbers as type code. For example, a system has two types of accounts. A number field in a class identifies the type: `1` for administrators and `2` for ordinary accounts. In this case, use one of these techniques to remove the type code:
      - [Replace Type Code with Class](#replace-type-code-with-class)
      - [Replace Type Code with Subclasses](#replace-type-code-with-subclasses)
      - [Replace Type Code with State/Strategy](#replace-type-code-with-statestrategy)
- **Steps**:
  1. Declare a constant with the value of the magic number.
  2. Find each occurrence of the magic number.
  3. For each occurrence, check again that the number at this place has the purpose of the constant. If it does, replace the number with the constant. This step is important, because the same number can have very different meanings. Then you can need different constants for it.
- **Example**:

  Before:

  ```text
  function canRent(person)
      return person.age >= 21

  function rentalPrice(person, days)
      if person.age < 25
          return days * 40 * 1.3
      return days * 40
  ```

  After:

  ```text
  MINIMUM_RENTAL_AGE = 21
  YOUNG_DRIVER_AGE = 25
  DAILY_RATE = 40
  YOUNG_DRIVER_SURCHARGE = 1.3

  function canRent(person)
      return person.age >= MINIMUM_RENTAL_AGE

  function rentalPrice(person, days)
      if person.age < YOUNG_DRIVER_AGE
          return days * DAILY_RATE * YOUNG_DRIVER_SURCHARGE
      return days * DAILY_RATE
  ```

- **Benefits**:
  - The symbolic constant can be live documentation for the meaning of the value.
  - A change to a constant value is much easier than a search of the full codebase for the number. Also, there is no risk that you change by accident the same number where it has a different purpose.
  - The code repeats a number or a string less often. This matters especially for a complex and long value, such as `3.14159` or `0xCAFEBABE`.
- **Source**: <https://refactoring.guru/replace-magic-number-with-symbolic-constant>

## Replace Type Code with Class

- **Problem**: A class has a field with type code. Operator conditions do not use the values of this type, and the values do not affect the behavior of the program.
- **Solution**: Make a new class. Use its objects in place of the type code values.
- **Why**:
  - *Type code* is a set of numbers or strings that lists the allowed values of an entity, in place of a separate data type. Constants frequently give clear names to these values. This is why type code is so frequent.
  - Type code frequently comes from a database field that codes a complex concept as a number or a string. For example, a field `plan` of a class `Account` keeps the service level as `F`, `S`, or `P`.
  - The setters of such a field frequently do not check the value that they get. Unexpected or wrong values can then cause large problems.
  - Also, these fields allow no type checks. The IDE accepts any number or string, and the program can even run and fail later.
- **Steps**:
  1. Create a new class. Give it a name that agrees with the purpose of the coded type. This entry calls it the *type class*.
  2. Copy the type code field into the type class as a private field. Add a getter for it. Only the constructor sets a value for this field.
  3. Add one static method per value of the coded type to the type class. This method creates a new type class object for that value.
  4. Make the type class the type of the coded field in the original class. The constructor and the setter of the field must create a new object of the type class. Change the getter of the field so that it calls the getter of the type class.
  5. Replace each use of a value of the coded type with a call to the related static method of the type class.
  6. Remove the constants of the coded type from the original class.
- **Example**:

  Before:

  ```text
  class Account
      const FREE = 0
      const STANDARD = 1
      const PREMIUM = 2
      field plan
      constructor(plan)
          this.plan = plan

  account = new Account(Account.PREMIUM)
  ```

  After:

  ```text
  class Plan
      private field code
      private constructor(code)
      static method free()     return new Plan(0)
      static method standard() return new Plan(1)
      static method premium()  return new Plan(2)
      method getCode()

  class Account
      field plan: Plan
      constructor(plan: Plan)
          this.plan = plan

  account = new Account(Plan.premium())
  ```

- **Benefits**:
  - Sets of primitive values, which coded types are, become complete classes with all the benefits of object-oriented programming.
  - The programming language can give type hints for values that go to methods and fields. Before, the compiler saw no difference between your numeric constant and a random number. Now the IDE warns you about data that does not fit the type class.
  - Code can move into the type classes. Complex operations with type values from many places of the program can now be in one or more type classes.
- **Drawbacks**:
  - Do not use this technique if control flow structures (`if`, `switch`, and similar) use the coded values to control class behavior. Then use [Replace Type Code with Subclasses](#replace-type-code-with-subclasses) or [Replace Type Code with State/Strategy](#replace-type-code-with-statestrategy).
- **Related**:
  - Similar: [Replace Type Code with Subclasses](#replace-type-code-with-subclasses), [Replace Type Code with State/Strategy](#replace-type-code-with-statestrategy)
- **Fixes smells**: [Primitive Obsession](../smells.md#primitive-obsession)
- **Source**: <https://refactoring.guru/replace-type-code-with-class>

## Replace Type Code with Subclasses

- **Problem**: A coded type directly affects the behavior of the program. The values of this field make different code run in conditionals.
- **Solution**: Make one subclass per value of the coded type. Then move the related behaviors into these subclasses. Use polymorphism in place of the control flow code.
- **Why**:
  - For the term *type code*, see [Replace Type Code with Class](#replace-type-code-with-class). This technique is a more complex version of that technique.
  - The allowed values of the field are still primitives, although they are frequently constants with clear names. Thus the code breaks easily. For example, a method gets the string `"gold"` in place of the constant `TIER_GOLD` with the value `"GOLD"`. Then the method does something that the author did not intend.
  - Here, the conditions of control flow code (`if`, `switch`, `?:`) use the coded values. Replace Type Code with Class would move all this control flow code to the type class. That type class would then be very similar to the original class, with the same problems.
- **Steps**:
  1. Use [Self Encapsulate Field](#self-encapsulate-field) to create a getter for the field with the type code.
  2. Make the constructor of the superclass private. Add a static factory method. Its parameters are the same as the parameters of the superclass constructor. One parameter takes the initial value of the coded type. The method uses it to select the subclass. This needs a large conditional, but it is the only necessary conditional. Elsewhere, subclasses and polymorphism are sufficient.
  3. Make one subclass per value of the coded type. Each subclass overrides the coded type getter and returns its own value.
  4. Remove the type code field from the superclass. Make its getter abstract.
  5. With the subclasses in place, you can now move the fields and the methods of the superclass into the related subclasses. Use [Push Down Field](dealing-with-generalization.md#push-down-field) and [Push Down Method](dealing-with-generalization.md#push-down-method).
  6. When you moved all that you can, use [Replace Conditional with Polymorphism](simplifying-conditional-expressions.md#replace-conditional-with-polymorphism). This removes the conditions that use the type code permanently.
- **Example**:

  Before:

  ```text
  class Ticket
      field tier   // "STANDARD" or "VIP"
      method price()
          if tier == "VIP"
              return 100
          return 40
  ```

  After:

  ```text
  abstract class Ticket
      static method create(tier)
          if tier == "VIP"
              return new VipTicket()
          return new StandardTicket()
      abstract method price()

  class StandardTicket extends Ticket
      method price()
          return 40

  class VipTicket extends Ticket
      method price()
          return 100
  ```

- **Benefits**:
  - The control flow code goes away. The code of a large `switch` moves to the correct subclasses. The program obeys the *Single Responsibility Principle* better and is easier to read.
  - A new value of the coded type needs only a new subclass. The existing code does not change (*Open/Closed Principle*).
  - The programming language can give type hints for methods and fields. Simple numeric or string values do not allow this.
- **Drawbacks**:
  - You cannot use this technique if the class already has a hierarchy, because inheritance cannot make a double hierarchy. Use [Replace Type Code with State/Strategy](#replace-type-code-with-statestrategy), which uses composition in place of inheritance.
  - Do not use this technique if the type code values can change after the creation of an object. The class of an object cannot change while the program runs. Here too, [Replace Type Code with State/Strategy](#replace-type-code-with-statestrategy) is an alternative.
- **Related**:
  - Opposite: [Replace Subclass with Fields](#replace-subclass-with-fields)
  - Similar: [Replace Type Code with Class](#replace-type-code-with-class), [Replace Type Code with State/Strategy](#replace-type-code-with-statestrategy)
- **Fixes smells**: [Primitive Obsession](../smells.md#primitive-obsession)
- **Source**: <https://refactoring.guru/replace-type-code-with-subclasses>

## Replace Type Code with State/Strategy

- **Problem**: A coded type affects behavior, but you cannot use subclasses to remove it.
- **Solution**: Replace the type code with a state object. To change the field value, put a different state object in place of the current one.
- **Why**:
  - For the term *type code*, see [Replace Type Code with Class](#replace-type-code-with-class).
  - Type code changes how a class behaves. Thus you cannot use [Replace Type Code with Class](#replace-type-code-with-class).
  - You cannot create subclasses for the coded type, because of the existing class hierarchy or for other reasons. Thus you cannot apply [Replace Type Code with Subclasses](#replace-type-code-with-subclasses).
  - This technique can use one of two design patterns: [State](../../../guru-patterns/references/state.md) or [Strategy](../../../guru-patterns/references/strategy.md). The implementation is the same for both patterns. To choose one of them:
    - If you want to divide a conditional that selects algorithms, use Strategy.
    - Sometimes each value of the coded type controls more than the choice of an algorithm. It controls the full condition of the class: its state, its field values, and many other actions. Then State is better.
- **Steps**:
  1. Use [Self Encapsulate Field](#self-encapsulate-field) to create a getter for the field with the type code.
  2. Create a new class. Give it a clear name that matches the purpose of the type code. The class acts as the *state* (or the *strategy*). Add an abstract getter for the coded field to it.
  3. Make one subclass of the state class per value of the coded type. Each subclass overrides the coded field getter and returns its own value.
  4. Add a static factory method to the abstract state class. Its parameter is a value of the coded type. The factory method uses this parameter to decide which state object to create. Its code needs a large conditional. After the refactoring, this conditional is the only one.
  5. Make the state class the type of the coded field in the original class. In the setter of the field, call the factory method of the state class to get new state objects.
  6. Now you can move the fields and the methods of the superclass into the related state subclasses. Use [Push Down Field](dealing-with-generalization.md#push-down-field) and [Push Down Method](dealing-with-generalization.md#push-down-method).
  7. When you moved all that you can, use [Replace Conditional with Polymorphism](simplifying-conditional-expressions.md#replace-conditional-with-polymorphism). This removes the conditionals that use the type code permanently.
- **Example**:

  Before:

  ```text
  class Order
      field status   // "NEW" or "SHIPPED"
      method canCancel()
          return status == "NEW"
      method setStatus(value)
          status = value
  ```

  After:

  ```text
  class Order
      field status: OrderStatus
      method canCancel()
          return status.canCancel()
      method setStatus(code)
          status = OrderStatus.create(code)

  abstract class OrderStatus
      static method create(code)   // NewStatus or ShippedStatus
      abstract method canCancel()

  class NewStatus extends OrderStatus
      method canCancel() return true
  class ShippedStatus extends OrderStatus
      method canCancel() return false
  ```

- **Benefits**:
  - The technique solves the case where the value of a coded field changes while the object exists. The code then replaces the state object that the original class refers to.
  - A new value of the coded type needs only a new state subclass. The existing code does not change. This agrees with the *Open/Closed Principle*.
- **Drawbacks**:
  - If the type code case is simple and you still use this technique, the program gets many additional classes that it does not need.
- **Related**:
  - Similar: [Replace Type Code with Class](#replace-type-code-with-class), [Replace Type Code with Subclasses](#replace-type-code-with-subclasses)
- **Fixes smells**: [Primitive Obsession](../smells.md#primitive-obsession)
- **Source**: <https://refactoring.guru/replace-type-code-with-state-strategy>

## Replace Subclass with Fields

- **Problem**: Subclasses differ only in their methods that return constants.
- **Solution**: In the parent class, use fields in place of these methods. Remove the subclasses.
- **Why**:
  - Sometimes refactoring is the correct way to prevent type code.
  - For example, the subclasses of a hierarchy can differ only in the values that some methods return. These methods do not even calculate their results. The methods, or the fields that the methods return, contain fixed results. To make the class structure simpler, you can compress the hierarchy into one class. That class has one or more fields with the necessary values, as the situation requires.
  - These changes can become necessary after you move much functionality from a class hierarchy to a different place. Then the hierarchy has less value, and its subclasses add nothing useful.
- **Steps**:
  1. Apply [Replace Constructor with Factory Method](simplifying-method-calls.md#replace-constructor-with-factory-method) to the subclasses.
  2. Replace the calls to subclass constructors with calls to the factory method of the superclass.
  3. In the superclass, declare a field for the value of each subclass method that returns a constant.
  4. Create a protected constructor in the superclass that sets the new fields.
  5. Create the subclass constructors, or change the existing ones. Make them call the new parent constructor with the related values.
  6. In the parent class, implement each constant method. It returns the related field value. Then the subclass no longer needs that method. Remove it.
  7. If the subclass constructor does more work, use [Inline Method](composing-methods.md#inline-method) to move the constructor into the factory method of the superclass.
  8. Remove the subclass.
- **Example**:

  Before:

  ```text
  abstract class Coin
      abstract method value()
  class Penny extends Coin
      method value() return 1
  class Dime extends Coin
      method value() return 10
  ```

  After:

  ```text
  class Coin
      private field cents
      protected constructor(cents)
          this.cents = cents
      static method penny() return new Coin(1)
      static method dime() return new Coin(10)
      method value() return cents
  ```

- **Benefits**:
  - The structure of the system is simpler. Subclasses are too much if you only want to return different values from different methods.
- **Related**:
  - Opposite: [Replace Type Code with Subclasses](#replace-type-code-with-subclasses)
- **Source**: <https://refactoring.guru/replace-subclass-with-fields>
